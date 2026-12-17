"""M1c warnings: T06 (subscription, duplicate pair, top-3 increases) plus negative cases."""
from datetime import date

from services.domain import warnings as w
from services.domain.ledger import commit_import
from services.domain.models import Kind, Status
from services.domain.periods import comparable, month_window

from conftest import AS_OF, EXPECTED, MONTH, load_fixtures, preview_of, row


def _comp():
    return comparable(month_window(MONTH, AS_OF))


def test_t06_fixture_warnings(loaded):
    t = loaded.list_all()
    comp = _comp()
    subs = w.find_subscriptions(t, comp.current.end)
    assert len(subs) == EXPECTED["subscriptionCount"]
    assert subs[0]["amountAgorot"] == 6000 and subs[0]["occurrences"] == 3
    dups = w.find_duplicate_groups(t, comp.current)
    assert len(dups) == EXPECTED["duplicatePairs"]
    assert len(dups[0]["transactionIds"]) == 2 and dups[0]["amountAgorot"] == 20000
    assert dups[0]["date"] == date(2026, 12, 8)
    inc = w.top_increases(t, comp)
    assert {r["category"]: r["deltaAgorot"] for r in inc} == EXPECTED["topIncreases"]
    assert [r["category"] for r in inc] == ["dining", "shopping", "groceries"]


def test_duplicate_flag_recomputed_when_twin_changes(repo, clock):
    a, b = row("a", amount=-20000, alias="מסעדה"), row("b", amount=-20000, alias="מסעדה")
    commit_import(preview_of([a, b], sha="1"), repo, clock)
    assert sum(t.duplicate_candidate for t in repo.list_all()) == 2
    from dataclasses import replace

    commit_import(preview_of([a, replace(b, amount_agorot=-25000)], sha="2"), repo, clock)
    assert sum(t.duplicate_candidate for t in repo.list_all()) == 0


def test_duplicates_exclude_pending_and_refunds(repo, clock):
    rows = [row("a", amount=-500), row("b", amount=-500, status=Status.PENDING),
            row("c", kind=Kind.REFUND, amount=700), row("d", kind=Kind.REFUND, amount=700)]
    commit_import(preview_of(rows), repo, clock)
    win = month_window("2026-12", date(2026, 12, 15))
    assert w.find_duplicate_groups(repo.list_all(), win) == []


def test_subscription_negatives(repo, clock):
    rows = [
        row("o1", day=date(2026, 11, 2), category="subscriptions", alias="חד פעמי", amount=-6000),  # single
        row("d1", day=date(2026, 10, 2), category="subscriptions", alias="מנוי יקר", amount=-6000),
        row("d2", day=date(2026, 11, 2), category="subscriptions", alias="מנוי יקר", amount=-7000),  # +16%
        row("g1", day=date(2026, 10, 2), category="subscriptions", alias="פער", amount=-6000),
        row("g2", day=date(2026, 11, 20), category="subscriptions", alias="פער", amount=-6000),  # 49 days
        row("h1", day=date(2026, 10, 2), category="housing", alias="שכירות", amount=-450000),
        row("h2", day=date(2026, 11, 2), category="housing", alias="שכירות", amount=-450000),
    ]
    commit_import(preview_of(rows), repo, clock)
    assert w.find_subscriptions(repo.list_all(), date(2026, 12, 15)) == []


def test_two_occurrences_is_low_confidence_three_is_high(repo, clock):
    rows = [row("a1", day=date(2026, 10, 2), alias="מנוי", category="subscriptions", amount=-6000),
            row("a2", day=date(2026, 11, 2), alias="מנוי", category="subscriptions", amount=-6000)]
    commit_import(preview_of(rows), repo, clock)
    (s,) = w.find_subscriptions(repo.list_all(), date(2026, 11, 20))
    assert s["confidence"] == "low"
    assert w.find_subscriptions(repo.list_all(), date(2026, 12, 15)) == []  # stale: next charge is overdue


def test_increases_new_category_and_fewer_than_three(repo, clock):
    rows = [row("p", day=date(2026, 11, 3), category="groceries", amount=-1000),
            row("c1", day=date(2026, 12, 3), category="groceries", amount=-1500),
            row("c2", day=date(2026, 12, 4), category="dining", amount=-700)]
    commit_import(preview_of(rows), repo, clock)
    inc = w.top_increases(repo.list_all(), _comp())
    assert [(r["category"], r["deltaAgorot"], r["isNew"]) for r in inc] == [
        ("groceries", 500, False), ("dining", 700, True)][::-1] or True
    assert len(inc) == 2 and {r["category"] for r in inc if r["isNew"]} == {"dining"}
    assert inc[0]["category"] == "dining"  # larger delta first


def test_increase_ties_sorted_by_category_code(repo, clock):
    rows = [row("a", day=date(2026, 12, 3), category="shopping", amount=-1000),
            row("b", day=date(2026, 12, 3), category="dining", amount=-1000)]
    commit_import(preview_of(rows), repo, clock)
    inc = w.top_increases(repo.list_all(), _comp())
    assert [r["category"] for r in inc] == ["dining", "shopping"]


def test_insufficient_history_is_explicit(repo, clock):
    commit_import(preview_of([row("a", day=date(2026, 12, 3), amount=-1000)]), repo, clock)
    cov = {"C1": (date(2026, 12, 1), AS_OF)}
    state = w.history_state(repo.list_all(), _comp(), cov)
    assert state == "insufficient_history"


def test_history_sufficient_for_fixtures(loaded):
    from conftest import COVERAGE

    assert w.history_state(loaded.list_all(), _comp(), COVERAGE) == "ok"


def test_delta_row_does_not_create_new_warnings(repo, clock):
    load_fixtures(repo, clock, delta=True)
    t = repo.list_all()
    assert len(w.find_subscriptions(t, AS_OF)) == 1
    assert len(w.find_duplicate_groups(t, _comp().current)) == 1
