"""The same repository suite runs on SQLite and DynamoDB (moto). T01-T10 engine-level numbers must match on both."""
from __future__ import annotations

from dataclasses import replace
from datetime import UTC, date, datetime

import pytest

from services.adapters.sqlite_repo import SqliteRepository
from services.domain.ledger import commit_import
from services.domain.models import Kind, Status
from services.domain.ports import PlanVersion, ReviewItem, StoredTransaction
from services.domain.snapshot import SnapshotFilters, build_snapshot

from tests.integration.conftest import AS_OF, COVERAGE, EXPECTED, MANIFEST, MONTH, SOURCES, fixture_preview, manifest_plan


def txn(n: int, *, day: date = date(2026, 12, 1), source: str = "C1", norm: str = "חנות", amount: int = -1000,
        **over) -> StoredTransaction:
    base = dict(id=f"00000000-0000-4000-8000-{n:012d}", source_id=source, source_ref_hash=f"ref{n}", txn_date=day,
                kind=Kind.EXPENSE, merchant_alias=norm, merchant_norm=norm, source_category=None, category="other",
                category_origin="unclassified", amount_agorot=amount, currency="ILS", status=Status.POSTED, cycle=None,
                revision=1, import_id="imp", duplicate_candidate=False)
    base.update(over)
    return StoredTransaction(**base)


# ---- port level --------------------------------------------------------------------------------------------
def test_insert_get_update_roundtrip(repo):
    t = txn(1, cycle="C1-12", source_category="מזון", status=Status.PENDING)
    repo.insert(t)
    assert repo.get_by_ref("C1", "ref1") == t
    assert repo.get_by_id(t.id) == t
    assert repo.get_by_ref("C1", "nope") is None and repo.get_by_id("missing") is None
    moved = replace(t, txn_date=date(2027, 1, 3), amount_agorot=-2500, revision=2, merchant_norm="אחר")
    repo.update(moved)  # moves across month partitions on DynamoDB
    assert repo.get_by_id(t.id) == moved and repo.get_by_ref("C1", "ref1") == moved
    assert [x.id for x in repo.list_all()] == [t.id]
    assert repo.find_weak_candidates("C1", "חנות", date(2026, 12, 1), -1000) == []
    assert [x.id for x in repo.find_weak_candidates("C1", "אחר", date(2027, 1, 3), -2500)] == [t.id]


def test_list_all_is_ordered_by_date_then_id_and_list_by_source_filters(repo):
    rows = [txn(3, day=date(2026, 11, 30)), txn(2, day=date(2026, 12, 2)), txn(1, day=date(2026, 12, 2), source="B1"),
            txn(4, day=date(2027, 1, 5))]
    for r in rows:
        repo.insert(r)
    assert [x.id for x in repo.list_all()] == [rows[0].id, rows[2].id, rows[1].id, rows[3].id]
    assert {x.id for x in repo.list_by_source("B1")} == {rows[2].id}


def test_money_is_integer_and_large_values_survive(repo):
    big = 2**53 - 1
    repo.insert(txn(1, amount=-big))
    got = repo.get_by_id(txn(1).id)
    assert got.amount_agorot == -big and type(got.amount_agorot) is int


def test_weak_candidates_match_exactly(repo):
    a, b = txn(1), txn(2, amount=-1001)
    repo.insert(a)
    repo.insert(b)
    assert [x.id for x in repo.find_weak_candidates("C1", "חנות", date(2026, 12, 1), -1000)] == [a.id]
    assert repo.find_weak_candidates("B1", "חנות", date(2026, 12, 1), -1000) == []


def test_replace_duplicate_flags_sets_exactly_the_given_ids(repo):
    rows = [txn(i) for i in range(1, 5)]
    for r in rows:
        repo.insert(r)
    repo.replace_duplicate_flags([rows[0].id, rows[1].id])
    assert {x.id for x in repo.list_all() if x.duplicate_candidate} == {rows[0].id, rows[1].id}
    repo.replace_duplicate_flags([rows[1].id, rows[3].id])
    assert {x.id for x in repo.list_all() if x.duplicate_candidate} == {rows[1].id, rows[3].id}
    repo.replace_duplicate_flags([])
    assert not any(x.duplicate_candidate for x in repo.list_all())


def test_set_category_and_rules(repo):
    t = txn(1)
    repo.insert(t)
    repo.set_category(t.id, "dining", "manual")
    got = repo.get_by_id(t.id)
    assert (got.category, got.category_origin, got.revision) == ("dining", "manual", 1)
    assert repo.get_rule("חנות") is None
    repo.save_manual_rule("חנות", "groceries")
    repo.save_manual_rule("חנות", "dining")
    assert repo.get_rule("חנות") == "dining"


def test_imports_and_review_items(repo):
    assert not repo.has_file("C1", "abc")
    when = datetime(2026, 12, 15, 12, 0, tzinfo=UTC)
    iid = repo.record_import("C1", "abc", when, {"new": 3, "updated": 1, "unchanged": 2, "rejected": 0,
                                                 "pending_review": 1})
    assert repo.has_file("C1", "abc") and not repo.has_file("B1", "abc")
    assert repo.list_import_ids() == [iid]
    item = ReviewItem("r-1", iid, "C1", 7, "ambiguous_weak_match", "חנות", date(2026, 12, 1), -1000)
    repo.add_review_item(item)
    assert repo.list_review_items() == [item]


def test_plan_versions_apply_from_their_month_onward(repo):
    assert repo.plan_for_month("2026-12") is None
    repo.save_plan_version(PlanVersion("2026-09", 1500000, 300000))
    repo.save_plan_version(PlanVersion("2027-01", 1600000, 200000, True))
    assert repo.plan_for_month("2026-08") is None
    assert repo.plan_for_month("2026-12") == PlanVersion("2026-09", 1500000, 300000, False)
    assert repo.plan_for_month("2027-01") == PlanVersion("2027-01", 1600000, 200000, True)
    assert repo.plan_for_month("2027-06").effective_month == "2027-01"
    repo.save_plan_version(PlanVersion("2027-01", 1700000, 100000))  # upsert
    assert repo.plan_for_month("2027-02").planned_income_agorot == 1700000


# ---- atomic() ----------------------------------------------------------------------------------------------
def test_atomic_rolls_back_everything_on_error(repo):
    with pytest.raises(RuntimeError):
        with repo.atomic():
            repo.insert(txn(1))
            repo.record_import("C1", "sha", datetime(2026, 12, 15, tzinfo=UTC), {})
            raise RuntimeError("boom")
    assert repo.list_all() == [] and not repo.has_file("C1", "sha") and repo.get_by_ref("C1", "ref1") is None


def test_atomic_reads_its_own_writes_and_nests(repo):
    with repo.atomic():
        repo.insert(txn(1))
        with repo.atomic():
            repo.insert(txn(2))
        assert repo.get_by_ref("C1", "ref2") is not None
        assert len(repo.list_all()) == 2
        assert [x.id for x in repo.find_weak_candidates("C1", "חנות", date(2026, 12, 1), -1000)] == [txn(1).id, txn(2).id]
    assert len(repo.list_all()) == 2


# ---- engine level (T01-T10 numbers) ------------------------------------------------------------------------
def load(repo, clock, *names):
    for n in names:
        commit_import(fixture_preview(n), repo, clock)


def snap(repo, **kw):
    return build_snapshot(repo, AS_OF, MONTH, kw.get("filters"), sources=SOURCES, coverage=COVERAGE, demo=True)


def test_fixture_import_matches_expected_json(repo, clock):
    repo.save_plan_version(manifest_plan())
    load(repo, clock, "bank.csv", "card.xlsx")
    assert len(repo.list_all()) == EXPECTED["rows"]
    s = snap(repo)
    k, p, w = s["kpis"], s["plan"], s["warnings"]
    assert (k["expense"], k["priorComparable"], k["averageDaily"], k["netCashflow"], k["actualIncome"], k["cardNet"]) == (
        EXPECTED["expense"], EXPECTED["priorComparable"], EXPECTED["averageDaily"], EXPECTED["netCashflow"],
        EXPECTED["actualIncome"], EXPECTED["cardNet"])
    assert k["changePctTenths"] == round(EXPECTED["changePct"] * 10) and k["topExpenseCount"] == EXPECTED["topExpenseCount"]
    assert (p["plannedBudget"], p["remainingBudget"], p["confirmedSavings"], p["savingsGap"], p["accountingSurplus"]) == (
        EXPECTED["plannedBudget"], EXPECTED["remainingBudget"], EXPECTED["confirmedSavings"], EXPECTED["savingsGap"],
        EXPECTED["accountingSurplus"])
    assert w["duplicatePairs"] == EXPECTED["duplicatePairs"] and w["subscriptionCount"] == EXPECTED["subscriptionCount"]
    assert {r["category"]: r["deltaAgorot"] for r in w["topIncreases"]} == EXPECTED["topIncreases"]


def test_delta_import_changes_the_version_and_numbers(repo, clock):
    repo.save_plan_version(manifest_plan())
    load(repo, clock, "bank.csv", "card.xlsx")
    before = snap(repo)
    load(repo, clock, MANIFEST["deltaFile"])
    after = snap(repo)
    assert before["dataVersion"] != after["dataVersion"]
    assert after["kpis"]["expense"] == EXPECTED["afterDelta"]["expense"]
    assert after["plan"]["remainingBudget"] == EXPECTED["afterDelta"]["remainingBudget"]
    assert len(repo.list_all()) == EXPECTED["afterDelta"]["rows"]


def test_reimporting_the_same_file_is_a_noop(repo, clock):
    load(repo, clock, "bank.csv")
    n, versions = len(repo.list_all()), len(repo.list_import_ids())
    result = commit_import(fixture_preview("bank.csv"), repo, clock)
    assert result.skipped_duplicate_file
    assert len(repo.list_all()) == n and len(repo.list_import_ids()) == versions


def test_manual_override_survives_a_reimport_with_changes(repo, clock):
    load(repo, clock, "bank.csv", "card.xlsx")
    t = next(x for x in repo.list_all() if x.category_origin != "manual")
    repo.set_category(t.id, "dining", "manual")
    load(repo, clock, MANIFEST["deltaFile"])
    assert repo.get_by_id(t.id).category == "dining"


def _strip(o):
    """Random ids differ per backend; everything else must be identical."""
    if isinstance(o, dict):
        return {k: _strip(v) for k, v in o.items() if k not in ("id", "dataVersion", "transactionIds")}
    if isinstance(o, list):
        return [_strip(v) for v in o]
    return o


def test_snapshots_are_identical_on_both_backends(dynamo_repo, clock):
    sqlite = SqliteRepository.memory()
    for r in (sqlite, dynamo_repo):
        r.save_plan_version(manifest_plan())
        load(r, clock, "bank.csv", "card.xlsx", MANIFEST["deltaFile"])
    for f in (None, SnapshotFilters("C1"), SnapshotFilters("B1")):
        assert _strip(snap(sqlite, filters=f)) == _strip(snap(dynamo_repo, filters=f))
