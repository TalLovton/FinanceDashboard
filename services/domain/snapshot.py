"""Versioned dashboard snapshot: a plain dict of integer agorot, codes and ISO strings (no Hebrew labels)."""
import hashlib
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date

from services.domain import analytics as an
from services.domain import plan as plan_mod
from services.domain import warnings as wr
from services.domain.models import Source, SourceKind
from services.domain.money import MAX_AGOROT
from services.domain.periods import Window, comparable, covers, month_key, month_window, prev_month
from services.domain.ports import SnapshotRepository
from services.domain.top_expenses import top_expenses

SCHEMA_VERSION = 1
ALGORITHM_VERSION = "m1c-1"

_PLAN_KEYS = ("plannedIncome", "savingsTarget", "allowDeficit", "effectiveMonth", "plannedBudget", "remainingBudget",
              "overspend", "confirmedSavings", "savingsGap", "actualIncome", "incomeVsPlan", "accountingSurplus")


@dataclass(frozen=True, slots=True)
class SnapshotFilters:
    source_id: str | None = None  # account or card filter; expense-side metrics only


def _win(w: Window) -> dict:
    return {"start": w.start.isoformat(), "end": w.end.isoformat(), "days": w.days, "closed": w.closed}


def _iso(o):
    if isinstance(o, date):
        return o.isoformat()
    if isinstance(o, dict):
        return {k: _iso(v) for k, v in o.items()}
    if isinstance(o, list):
        return [_iso(v) for v in o]
    return o


def _assert_json_safe(o) -> None:
    if isinstance(o, bool):
        return
    if isinstance(o, int):
        if abs(o) > MAX_AGOROT:
            raise OverflowError("snapshot integer exceeds 2^53-1")
    elif isinstance(o, dict):
        for v in o.values():
            _assert_json_safe(v)
    elif isinstance(o, list):
        for v in o:
            _assert_json_safe(v)


def build_snapshot(
    repo: SnapshotRepository,
    as_of: date,
    month: str,
    filters: SnapshotFilters | None = None,
    *,
    sources: Mapping[str, Source],
    coverage: Mapping[str, tuple[date, date]] | None = None,
    demo: bool = False,
) -> dict:
    """Build the dashboard snapshot for `month`.

    `coverage` is the declared (start, end) per source. Without it, each source is assumed covered from its
    first row through `as_of`.
    """
    filters = filters or SnapshotFilters()
    txns = repo.list_all()
    if filters.source_id is not None and filters.source_id not in sources:
        raise ValueError("unknown source filter")
    scope_ids = {filters.source_id} if filters.source_id else None
    checking = {s for s, v in sources.items() if v.kind == SourceKind.CHECKING}
    cards = {s for s, v in sources.items() if v.kind == SourceKind.CARD}
    cov: dict[str, tuple[date, date]] = {}
    for sid in sources:
        if coverage and sid in coverage:
            cov[sid] = coverage[sid]
        else:
            firsts = [t.txn_date for t in txns if t.source_id == sid]
            cov[sid] = (min(firsts), as_of) if firsts else (as_of, as_of)
    in_scope = {s: c for s, c in cov.items() if scope_ids is None or s in scope_ids}

    def window_ok(w: Window) -> bool:
        return all(covers(c, w) for c in in_scope.values())

    win = month_window(month, as_of)
    comp = comparable(win)
    partial = not window_ok(win)
    compare_ok = not partial and window_ok(comp.prior)

    e = an.expense_total(txns, win, scope_ids)
    e_cmp = an.expense_total(txns, comp.current, scope_ids)
    prior = an.expense_total(txns, comp.prior, scope_ids)
    e_house = an.expense_total(txns, win)
    income = an.actual_income(txns, win)
    savings = an.savings_confirmed(txns, win)
    top = top_expenses(txns, win, scope_ids)

    kpis = {
        "expense": e,
        "priorComparable": prior if compare_ok else None,
        "changePctTenths": an.change_tenths(e_cmp, prior) if compare_ok else None,
        "averageDaily": None if partial else an.average_daily(e, win.days),
        "netCashflow": an.net_cashflow(txns, win, checking),
        "bankBalance": an.bank_balance(txns),
        "actualIncome": income,
        "cardNet": an.card_net(txns, win, cards),
        "topExpenseCount": len(top),
    }

    plan_row = repo.plan_for_month(month)
    if plan_row is None:
        plan = {k: None for k in _PLAN_KEYS}
        plan["configured"] = False
    else:
        plan = {**plan_mod.evaluate(plan_row, expense=e_house, income=income, savings_net=savings), "configured": True}

    state = wr.history_state(txns, comp, cov, scope_ids)
    dups = wr.find_duplicate_groups(txns, win, scope_ids)
    subs = wr.find_subscriptions(txns, win.end, scope_ids) if state == "ok" else []
    incs = wr.top_increases(txns, comp, scope_ids) if state == "ok" else []
    warnings = {"state": state, "duplicatePairs": wr.duplicate_pair_count(dups), "duplicates": dups,
                "subscriptionCount": len(subs), "subscriptions": subs, "topIncreases": incs}

    start_month = month_key(min(c[0] for c in cov.values())) if cov else month
    trend, m = [], month
    while m >= start_month:
        w = month_window(m, as_of)
        p = repo.plan_for_month(m)
        trend.append({"month": m, "expenseAgorot": an.expense_total(txns, w, scope_ids),
                      "incomeAgorot": an.actual_income(txns, w), "partial": not window_ok(w),
                      "hasData": an.has_posted_rows(txns, w, scope_ids),
                      "targetAgorot": None if p is None else p.planned_income_agorot - p.savings_target_agorot})
        m = prev_month(m)
    trend.reverse()

    filt = "filtered" if scope_ids else "household"
    snapshot = {
        "schemaVersion": SCHEMA_VERSION,
        "algorithmVersion": ALGORITHM_VERSION,
        "dataVersion": hashlib.sha256("\n".join(repo.list_import_ids()).encode()).hexdigest()[:16],
        "asOf": as_of.isoformat(),
        "month": month,
        "demo": demo,
        "filters": {"sourceId": filters.source_id},
        "coverage": {
            "start": min(c[0] for c in in_scope.values()).isoformat() if in_scope else None,
            "end": max(c[1] for c in in_scope.values()).isoformat() if in_scope else None,
            "partial": partial,
            "window": _win(win), "priorWindow": _win(comp.prior), "comparisonWindow": _win(comp.current),
            "comparisonCut": comp.cut,
        },
        "scope": {
            "kpis.expense": filt, "kpis.priorComparable": filt, "kpis.changePctTenths": filt,
            "kpis.averageDaily": filt, "kpis.cardNet": "household", "kpis.netCashflow": "household",
            "kpis.bankBalance": "household", "kpis.actualIncome": "household", "kpis.topExpenseCount": filt,
            "plan": "household", "categoryBreakdown": filt, "warnings": filt, "topExpenses": filt,
            "trend": filt,
        },
        "kpis": kpis,
        "plan": plan,
        "categoryBreakdown": an.category_breakdown(txns, win, scope_ids),
        "warnings": warnings,
        "topExpenses": top,
        "trend": trend,
        "sources": [
            {"id": sid, "kind": src.kind.value, "coverageStart": cov[sid][0].isoformat(),
             "coverageEnd": cov[sid][1].isoformat(), "rows": sum(t.source_id == sid for t in txns)}
            for sid, src in sorted(sources.items())
        ],
    }
    snapshot = _iso(snapshot)
    _assert_json_safe(snapshot)
    return snapshot
