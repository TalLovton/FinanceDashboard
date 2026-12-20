"""M1c snapshot: every expected.json key, schema validation, filters/scope, T09 versioning."""
import json
from datetime import date

import jsonschema
import pytest

from services.domain.ledger import commit_import
from services.domain.money import MAX_AGOROT
from services.domain.snapshot import SnapshotFilters, build_snapshot

from conftest import (AS_OF, B1, C1, COVERAGE, EXPECTED, FIXTURES, MANIFEST, MONTH, fixture_preview, load_fixtures,
                      manifest_plan)

SCHEMA = json.loads((FIXTURES.parent / "docs" / "contracts" / "dashboard-snapshot.schema.json").read_text("utf-8"))
SOURCES = {"B1": B1, "C1": C1}


def snap(repo, month=MONTH, filters=None):
    return build_snapshot(repo, AS_OF, month, filters, sources=SOURCES, coverage=COVERAGE, demo=True)


@pytest.fixture
def planned(loaded):
    loaded.save_plan_version(manifest_plan())
    return loaded


def _ints(o):
    if isinstance(o, bool):
        return
    if isinstance(o, int):
        yield o
    elif isinstance(o, dict):
        for v in o.values():
            yield from _ints(v)
    elif isinstance(o, list):
        for v in o:
            yield from _ints(v)


def test_all_expected_keys(planned):
    s = snap(planned)
    k, p, wn = s["kpis"], s["plan"], s["warnings"]
    assert k["expense"] == EXPECTED["expense"]
    assert k["priorComparable"] == EXPECTED["priorComparable"]
    assert k["changePctTenths"] == round(EXPECTED["changePct"] * 10)
    assert k["averageDaily"] == EXPECTED["averageDaily"]
    assert k["netCashflow"] == EXPECTED["netCashflow"]
    assert k["bankBalance"] is EXPECTED["bankBalance"] is None
    assert k["actualIncome"] == EXPECTED["actualIncome"]
    assert k["cardNet"] == EXPECTED["cardNet"]
    assert k["topExpenseCount"] == EXPECTED["topExpenseCount"] == len(s["topExpenses"])
    assert p["plannedBudget"] == EXPECTED["plannedBudget"]
    assert p["remainingBudget"] == EXPECTED["remainingBudget"]
    assert p["confirmedSavings"] == EXPECTED["confirmedSavings"]
    assert p["savingsGap"] == EXPECTED["savingsGap"]
    assert p["accountingSurplus"] == EXPECTED["accountingSurplus"]
    assert wn["duplicatePairs"] == EXPECTED["duplicatePairs"]
    assert wn["subscriptionCount"] == EXPECTED["subscriptionCount"]
    assert {r["category"]: r["deltaAgorot"] for r in wn["topIncreases"]} == EXPECTED["topIncreases"]
    assert sum(r["amountAgorot"] for r in s["categoryBreakdown"]) == EXPECTED["expense"]
    assert s["demo"] is True and s["asOf"] == "2026-12-15"


def test_schema_valid_json_safe_and_no_floats(planned):
    s = snap(planned)
    jsonschema.validate(json.loads(json.dumps(s)), SCHEMA)
    assert all(abs(i) <= MAX_AGOROT for i in _ints(s))
    assert "float" not in json.dumps(s)  # sanity: pure JSON ints/strings


def test_schema_rejects_bad_snapshot(planned):
    bad = json.loads(json.dumps(snap(planned)))
    del bad["dataVersion"]
    with pytest.raises(jsonschema.ValidationError):
        jsonschema.validate(bad, SCHEMA)


def test_snapshot_without_plan_and_other_months_validate(loaded):
    for month in ("2026-09", "2026-10", "2026-11", MONTH):
        jsonschema.validate(json.loads(json.dumps(snap(loaded, month))), SCHEMA)
    assert snap(loaded)["plan"]["plannedBudget"] is None


def test_partial_september_not_compared(loaded):
    s = snap(loaded, "2026-09")
    assert s["coverage"]["partial"] is True
    assert s["kpis"]["changePctTenths"] is None and s["kpis"]["averageDaily"] is None


def test_card_filter_changes_expense_not_household_scope(planned):
    s = snap(planned, filters=SnapshotFilters(source_id="C1"))
    assert s["kpis"]["expense"] == EXPECTED["cardNet"]
    assert s["kpis"]["netCashflow"] == EXPECTED["netCashflow"]
    assert s["scope"]["kpis.expense"] == "filtered" and s["scope"]["kpis.netCashflow"] == "household"
    assert s["scope"]["plan"] == "household"
    assert s["plan"]["remainingBudget"] == EXPECTED["remainingBudget"]
    assert all(r["sourceId"] == "C1" for r in s["topExpenses"])
    assert s["kpis"]["priorComparable"] == 66000


def test_t09_versioning(repo, clock):
    manifest = MANIFEST
    repo.save_plan_version(manifest_plan())
    load_fixtures(repo, clock)
    v1 = snap(repo)
    assert snap(repo)["dataVersion"] == v1["dataVersion"]
    commit_import(fixture_preview(manifest["deltaFile"]), repo, clock)
    v2 = snap(repo)
    assert v2["dataVersion"] != v1["dataVersion"]
    after = EXPECTED["afterDelta"]
    assert v2["kpis"]["expense"] == after["expense"]
    assert v2["plan"]["remainingBudget"] == after["remainingBudget"]
    assert len(repo.list_all()) == after["rows"]
    commit_import(fixture_preview(manifest["deltaFile"]), repo, clock)  # repeat: file no-op
    assert snap(repo)["dataVersion"] == v2["dataVersion"] and len(repo.list_all()) == after["rows"]


def test_trend_marks_partial_months_and_target(planned):
    months = {r["month"]: r for r in snap(planned)["trend"]}
    assert months["2026-09"]["partial"] is True and months["2026-11"]["partial"] is False
    assert months[MONTH]["targetAgorot"] == EXPECTED["plannedBudget"]
    assert months[MONTH]["expenseAgorot"] == EXPECTED["expense"]


def test_trend_says_which_months_have_no_data_so_nobody_plots_them_as_zero(planned):
    months = {r["month"]: r for r in snap(planned)["trend"]}
    assert months["2026-09"]["hasData"] is False          # covered on paper, but no row exists: not a real zero
    assert months["2026-09"]["partial"] is True            # (partial coverage is a separate fact)
    assert all(months[m]["hasData"] is True for m in ("2026-10", "2026-11", MONTH))


def test_a_month_with_only_pending_rows_has_no_plotted_data(repo, clock):
    from datetime import date

    from services.domain.ledger import commit_import
    from services.domain.models import Status

    from conftest import C1, preview_of, row
    from services.domain.snapshot import build_snapshot
    from services.domain.models import Source, SourceKind

    commit_import(preview_of([row("p", day=date(2026, 11, 3), status=Status.PENDING),
                              row("q", day=date(2026, 12, 3), amount=-500)]), repo, clock)
    sources = {"C1": Source("C1", SourceKind.CARD, "card", "ILS")}
    s = build_snapshot(repo, date(2026, 12, 15), "2026-12", sources=sources,
                       coverage={"C1": (date(2026, 11, 1), date(2026, 12, 15))})
    by = {t["month"]: t for t in s["trend"]}
    assert by["2026-11"]["hasData"] is False and by["2026-12"]["hasData"] is True


def test_sources_status(planned):
    ids = {r["id"] for r in snap(planned)["sources"]}
    assert ids == {"B1", "C1"}
