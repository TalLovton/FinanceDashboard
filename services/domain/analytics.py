"""Pure metric functions over ledger rows. Integer agorot only; percentages as integer tenths, rounded half-up."""
from collections import defaultdict
from collections.abc import Iterable

from services.domain.models import Kind, Status
from services.domain.periods import Window
from services.domain.ports import StoredTransaction


def div_half_up(num: int, den: int) -> int:
    """Integer division rounded half away from zero. `den` must be positive."""
    if den <= 0:
        raise ValueError("denominator must be positive")
    q, r = divmod(abs(num), den)
    if 2 * r >= den:
        q += 1
    return q if num >= 0 else -q


def _posted(txns: Iterable[StoredTransaction], win: Window, source_ids: set[str] | None = None):
    for t in txns:
        if t.status == Status.POSTED and win.start <= t.txn_date <= win.end and (
            source_ids is None or t.source_id in source_ids
        ):
            yield t


def _expense_rows(txns, win, source_ids=None):
    return (t for t in _posted(txns, win, source_ids) if t.kind in (Kind.EXPENSE, Kind.REFUND))


def has_posted_rows(txns: Iterable[StoredTransaction], win: Window, source_ids: set[str] | None = None) -> bool:
    """True when at least one posted row falls in the window. A month without any is "no data", never a real 0."""
    return any(True for _ in _posted(txns, win, source_ids))


def expense_total(txns: Iterable[StoredTransaction], win: Window, source_ids: set[str] | None = None) -> int:
    """E: posted expenses minus refunds by posting date. Settlements, transfers and savings never count."""
    return -sum(t.amount_agorot for t in _expense_rows(txns, win, source_ids))


def change_tenths(current: int, prior: int) -> int | None:
    """Percent change in tenths of a percent (92 = 9.2%). None when the base is zero or negative."""
    if prior <= 0:
        return None
    return div_half_up(1000 * (current - prior), prior)


def average_daily(expense: int, days: int) -> int:
    return div_half_up(expense, days)


def pct_tenths(amount: int, total: int) -> int | None:
    """Share of positive total, in tenths of a percent. None when the total is not positive."""
    if total <= 0:
        return None
    return div_half_up(1000 * amount, total)


def net_cashflow(txns: Iterable[StoredTransaction], win: Window, checking_ids: set[str]) -> int:
    """Signed sum of posted checking rows (settlements and savings transfers included). Card purchases excluded."""
    return sum(t.amount_agorot for t in _posted(txns, win, checking_ids))


def actual_income(txns: Iterable[StoredTransaction], win: Window) -> int:
    return sum(t.amount_agorot for t in _posted(txns, win) if t.kind == Kind.INCOME)


def card_net(txns: Iterable[StoredTransaction], win: Window, card_ids: set[str]) -> int:
    return expense_total(txns, win, card_ids)


def bank_balance(_txns: Iterable[StoredTransaction]) -> int | None:
    """Only a balance reported by the source counts; v1 files carry none, and it is never inferred."""
    return None


def savings_confirmed(txns: Iterable[StoredTransaction], win: Window) -> int | None:
    """A: verified transfers to savings minus withdrawals. None when no savings row was ever tracked."""
    all_txns = list(txns)
    if not any(t.kind == Kind.SAVINGS for t in all_txns):
        return None
    return -sum(t.amount_agorot for t in _posted(all_txns, win) if t.kind == Kind.SAVINGS)


def category_breakdown(txns: Iterable[StoredTransaction], win: Window, source_ids: set[str] | None = None) -> list[dict]:
    """Per-category net expense (unclassified included); the amounts sum to E."""
    by: dict[str, int] = defaultdict(int)
    for t in _expense_rows(txns, win, source_ids):
        by[t.category] -= t.amount_agorot
    total = sum(by.values())
    rows = [{"category": c, "amountAgorot": a, "pctTenths": pct_tenths(a, total)} for c, a in by.items() if a != 0]
    rows.sort(key=lambda r: (-r["amountAgorot"], r["category"]))
    return rows
