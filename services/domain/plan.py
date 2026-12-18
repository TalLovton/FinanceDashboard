"""Savings-first plan: B = P - S, R = B - E, A from verified savings, gap = max(0, S - A). Agorot only."""
import hashlib

from services.domain.errors import AmountError, PlanError
from services.domain.money import parse_amount
from services.domain.ports import PlanRepository, PlanVersion


def parse_plan_amount(text: str) -> int:
    """Parse a plan amount: non-negative, at most 2 decimals."""
    try:
        value = parse_amount(text)
    except AmountError as exc:
        raise PlanError(str(exc)) from exc
    if value < 0:
        raise PlanError("plan amounts must not be negative")
    return value


def validate(planned_income: int, savings_target: int, allow_deficit: bool) -> None:
    if planned_income < 0 or savings_target < 0:
        raise PlanError("plan amounts must not be negative")
    if savings_target > planned_income and not allow_deficit:
        raise PlanError("savings target exceeds planned income; explicit deficit approval required")


def plan_version(v: PlanVersion) -> str:
    """Opaque version of one saved plan (for If-Match): changes whenever its month or values change."""
    stamp = f"{v.effective_month}|{v.planned_income_agorot}|{v.savings_target_agorot}|{int(v.allow_deficit)}"
    return hashlib.sha256(stamp.encode()).hexdigest()[:16]


def set_plan(repo: PlanRepository, effective_month: str, planned_income: int, savings_target: int,
             allow_deficit: bool = False) -> PlanVersion:
    """Validate and save a plan version that applies from `effective_month` onward."""
    validate(planned_income, savings_target, allow_deficit)
    version = PlanVersion(effective_month, planned_income, savings_target, allow_deficit)
    repo.save_plan_version(version)
    return version


def evaluate(plan: PlanVersion, *, expense: int, income: int, savings_net: int | None) -> dict:
    budget = plan.planned_income_agorot - plan.savings_target_agorot
    remaining = budget - expense
    gap = None if savings_net is None else max(0, plan.savings_target_agorot - savings_net)
    return {
        "plannedIncome": plan.planned_income_agorot,
        "savingsTarget": plan.savings_target_agorot,
        "allowDeficit": plan.allow_deficit,
        "effectiveMonth": plan.effective_month,
        "plannedBudget": budget,
        "remainingBudget": remaining,
        "overspend": remaining < 0,
        "confirmedSavings": savings_net,
        "savingsGap": gap,
        "actualIncome": income,
        "incomeVsPlan": income - plan.planned_income_agorot,
        "accountingSurplus": income - expense,
    }
