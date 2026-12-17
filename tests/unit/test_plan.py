"""M1c savings-first plan: T08 (December), T10 (January change), validation and edge cases."""
import pytest

from services.domain import analytics as an
from services.domain import plan as pl
from services.domain.errors import PlanError
from services.domain.periods import month_window
from services.domain.ports import PlanVersion

from conftest import AS_OF, EXPECTED, MANIFEST, MONTH, manifest_plan

P, S = MANIFEST["plannedIncomeAgorot"], MANIFEST["savingsTargetAgorot"]


def test_t08_december_figures(loaded):
    loaded.save_plan_version(manifest_plan())
    t = loaded.list_all()
    w = month_window(MONTH, AS_OF)
    r = pl.evaluate(loaded.plan_for_month(MONTH), expense=an.expense_total(t, w),
                    income=an.actual_income(t, w), savings_net=an.savings_confirmed(t, w))
    assert r["plannedBudget"] == EXPECTED["plannedBudget"]
    assert r["remainingBudget"] == EXPECTED["remainingBudget"]
    assert r["confirmedSavings"] == EXPECTED["confirmedSavings"]
    assert r["savingsGap"] == EXPECTED["savingsGap"]
    assert r["accountingSurplus"] == EXPECTED["accountingSurplus"]
    assert r["overspend"] is False


def test_t10_change_applies_from_selected_month_only(repo):
    repo.save_plan_version(manifest_plan())
    repo.save_plan_version(PlanVersion("2027-01", P, 350000, False))
    assert repo.plan_for_month("2026-12").savings_target_agorot == S
    jan = repo.plan_for_month("2027-01")
    assert P - jan.savings_target_agorot == 1150000
    assert repo.plan_for_month("2027-03") == jan
    assert repo.plan_for_month("2026-08") is None


def test_overspend_reports_full_amount():
    r = pl.evaluate(PlanVersion("2026-12", 1000, 200, False), expense=1500, income=0, savings_net=None)
    assert (r["remainingBudget"], r["overspend"]) == (-700, True)


def test_unknown_savings_is_null_not_zero():
    r = pl.evaluate(PlanVersion("2026-12", 1000, 200, False), expense=0, income=0, savings_net=None)
    assert r["confirmedSavings"] is None and r["savingsGap"] is None


def test_zero_target_and_gap_floor():
    r = pl.evaluate(PlanVersion("2026-12", 1000, 0, False), expense=0, income=0, savings_net=500)
    assert r["savingsGap"] == 0
    r = pl.evaluate(PlanVersion("2026-12", 1000, 100, False), expense=0, income=0, savings_net=500)
    assert r["savingsGap"] == 0  # surplus savings never negative gap


def test_zero_income_mid_month_surplus_negative():
    r = pl.evaluate(PlanVersion("2026-12", 1000, 100, False), expense=300, income=0, savings_net=0)
    assert r["accountingSurplus"] == -300


def test_validation():
    with pytest.raises(PlanError):
        pl.validate(-1, 0, False)
    with pytest.raises(PlanError):
        pl.validate(100, -1, False)
    with pytest.raises(PlanError):
        pl.validate(100, 200, False)  # deficit needs explicit allow
    pl.validate(100, 200, True)
    assert pl.parse_plan_amount("1,500.50") == 150050
    with pytest.raises(PlanError):
        pl.parse_plan_amount("10.123")
    with pytest.raises(PlanError):
        pl.parse_plan_amount("-5")


def test_set_plan_validates_before_saving(repo):
    with pytest.raises(PlanError):
        pl.set_plan(repo, "2026-12", 100, 200)
    assert repo.plan_for_month("2026-12") is None
    pl.set_plan(repo, "2026-12", 100, 200, allow_deficit=True)
    assert repo.plan_for_month("2026-12").allow_deficit is True
