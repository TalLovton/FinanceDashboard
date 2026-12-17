"""Top expenses: expenses only; amount desc, date desc, stable id; at most 10."""
from collections.abc import Iterable

from services.domain.models import Kind, Status
from services.domain.periods import Window
from services.domain.ports import StoredTransaction

TOP_LIMIT = 10


def top_expenses(txns: Iterable[StoredTransaction], win: Window, source_ids: set[str] | None = None) -> list[dict]:
    rows = [
        t for t in txns
        if t.kind == Kind.EXPENSE and t.status == Status.POSTED and win.start <= t.txn_date <= win.end
        and (source_ids is None or t.source_id in source_ids)
    ]
    rows.sort(key=lambda t: t.id)                         # stable id last
    rows.sort(key=lambda t: t.txn_date, reverse=True)     # then date desc
    rows.sort(key=lambda t: t.amount_agorot)              # amounts are negative: largest spend first
    return [
        {"id": t.id, "date": t.txn_date, "merchant": t.merchant_alias, "category": t.category,
         "sourceId": t.source_id, "kind": t.kind.value, "amountAgorot": -t.amount_agorot,
         "duplicateCandidate": t.duplicate_candidate}
        for t in rows[:TOP_LIMIT]
    ]
