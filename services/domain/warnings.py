"""Warning rules per docs/01-Product.md: subscriptions, suspected duplicate charges, top-3 increases.

Thresholds are named constants so they can be tuned in one place.
"""
from collections import defaultdict
from collections.abc import Iterable
from datetime import date

from services.domain.analytics import div_half_up
from services.domain.models import Kind, Status
from services.domain.periods import Comparison, Window, covers, month_key
from services.domain.ports import StoredTransaction

SUB_MIN_OCCURRENCES = 2            # two consecutive months at least
SUB_HIGH_CONFIDENCE_OCCURRENCES = 3
SUB_GAP_DAYS = (25, 35)            # inclusive gap between consecutive charges
SUB_PRICE_TOLERANCE_PCT = 10       # versus the previous charge
# Rent, groceries, fuel, dining and shopping repeat monthly without being subscriptions.
SUB_ELIGIBLE_CATEGORIES = frozenset({"subscriptions", "unclassified", "other"})
INCREASE_LIMIT = 3
HISTORY_MIN_MONTHS = 2


def duplicate_groups(txns: Iterable[StoredTransaction], *, posted_only: bool,
                     win: Window | None = None) -> list[list[StoredTransaction]]:
    """Expense rows with different source ids but the same source, merchant, amount, date and status."""
    groups: dict[tuple, list[StoredTransaction]] = defaultdict(list)
    for t in txns:
        if t.kind != Kind.EXPENSE or (posted_only and t.status != Status.POSTED):
            continue
        if win is not None and not (win.start <= t.txn_date <= win.end):
            continue
        groups[(t.source_id, t.merchant_norm, t.txn_date, t.amount_agorot, t.status)].append(t)
    return [sorted(g, key=lambda t: t.id) for k, g in sorted(groups.items(), key=lambda kv: str(kv[0])) if len(g) > 1]


def find_duplicate_groups(txns: Iterable[StoredTransaction], win: Window,
                          source_ids: set[str] | None = None) -> list[dict]:
    rows = [t for t in txns if source_ids is None or t.source_id in source_ids]
    return [
        {"transactionIds": [t.id for t in g], "sourceId": g[0].source_id, "merchant": g[0].merchant_alias,
         "date": g[0].txn_date, "amountAgorot": -g[0].amount_agorot}
        for g in duplicate_groups(rows, posted_only=True, win=win)
    ]


def duplicate_pair_count(groups: list[dict]) -> int:
    return sum(len(g["transactionIds"]) * (len(g["transactionIds"]) - 1) // 2 for g in groups)


def recompute_duplicate_flags(repo) -> None:
    """Recompute every duplicate-candidate flag from the current rows, so a changed twin clears or moves it."""
    ids = [t.id for g in duplicate_groups(repo.list_all(), posted_only=False) for t in g]
    repo.replace_duplicate_flags(ids)


def find_subscriptions(txns: Iterable[StoredTransaction], as_of: date,
                       source_ids: set[str] | None = None) -> list[dict]:
    by: dict[tuple[str, str], list[StoredTransaction]] = defaultdict(list)
    for t in txns:
        if (t.kind == Kind.EXPENSE and t.status == Status.POSTED and t.txn_date <= as_of
                and t.category in SUB_ELIGIBLE_CATEGORIES and (source_ids is None or t.source_id in source_ids)):
            by[(t.source_id, t.merchant_norm)].append(t)
    out: list[dict] = []
    for (source_id, norm), items in sorted(by.items()):
        items.sort(key=lambda t: (t.txn_date, t.id))
        chain = [items[0]]
        for t in items[1:]:
            prev = chain[-1]
            gap = (t.txn_date - prev.txn_date).days
            drift_ok = abs(t.amount_agorot - prev.amount_agorot) * 100 <= SUB_PRICE_TOLERANCE_PCT * abs(prev.amount_agorot)
            chain = [*chain, t] if SUB_GAP_DAYS[0] <= gap <= SUB_GAP_DAYS[1] and drift_ok else [t]
        if len(chain) < SUB_MIN_OCCURRENCES or (as_of - chain[-1].txn_date).days > SUB_GAP_DAYS[1]:
            continue
        out.append({
            "sourceId": source_id, "merchantNorm": norm, "merchant": chain[-1].merchant_alias,
            "amountAgorot": -chain[-1].amount_agorot, "occurrences": len(chain),
            "dates": [t.txn_date for t in chain], "transactionIds": [t.id for t in chain],
            "confidence": "high" if len(chain) >= SUB_HIGH_CONFIDENCE_OCCURRENCES else "low",
        })
    return out


def _category_net(txns: Iterable[StoredTransaction], win: Window, source_ids: set[str] | None) -> dict[str, int]:
    net: dict[str, int] = defaultdict(int)
    for t in txns:
        if (t.status == Status.POSTED and t.kind in (Kind.EXPENSE, Kind.REFUND) and win.start <= t.txn_date <= win.end
                and (source_ids is None or t.source_id in source_ids)):
            net[t.category] -= t.amount_agorot
    return net


def top_increases(txns: Iterable[StoredTransaction], comp: Comparison,
                  source_ids: set[str] | None = None) -> list[dict]:
    """Largest positive shekel increases by category between the comparable windows (ties: category code)."""
    rows = list(txns)
    cur, base = _category_net(rows, comp.current, source_ids), _category_net(rows, comp.prior, source_ids)
    out = []
    for cat in set(cur) | set(base):
        delta = cur.get(cat, 0) - base.get(cat, 0)
        if delta > 0:
            b = base.get(cat, 0)
            out.append({"category": cat, "deltaAgorot": delta, "isNew": b <= 0,
                        "pctTenths": None if b <= 0 else div_half_up(1000 * delta, b)})
    out.sort(key=lambda r: (-r["deltaAgorot"], r["category"]))
    return out[:INCREASE_LIMIT]


def history_state(txns: Iterable[StoredTransaction], comp: Comparison,
                  coverage: dict[str, tuple[date, date]], source_ids: set[str] | None = None) -> str:
    """'ok' or 'insufficient_history' (never silently 'no warnings')."""
    scoped = {s: c for s, c in coverage.items() if source_ids is None or s in source_ids}
    months = {month_key(t.txn_date) for t in txns if t.txn_date <= comp.current.end
              and (source_ids is None or t.source_id in source_ids)}
    if not scoped or len(months) < HISTORY_MIN_MONTHS or not all(covers(c, comp.prior) for c in scoped.values()):
        return "insufficient_history"
    return "ok"


__all__ = ["find_duplicate_groups", "find_subscriptions", "top_increases", "history_state",
           "recompute_duplicate_flags", "duplicate_pair_count", "duplicate_groups"]
