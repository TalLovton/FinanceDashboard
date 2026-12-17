"""Settlement reconciliation: checking-account settlements vs. card cycles. Agorot only; gaps stay visible."""
from collections import defaultdict
from dataclasses import dataclass

from services.domain.models import Kind
from services.domain.ports import StoredTransaction


@dataclass(frozen=True, slots=True)
class SettlementLink:
    """Which card source a checking account's settlements pay for (the issuer pairing)."""

    checking_source_id: str
    card_source_id: str


@dataclass(frozen=True, slots=True)
class ReconciliationResult:
    cycle: str
    card_source_id: str
    status: str  # matched | gap | open | unmatched_no_detail
    settlement_ids: tuple[str, ...]
    settled_agorot: int
    cycle_net_agorot: int  # expenses - refunds
    gap_agorot: int  # settled - net; never absorbed into "other"
    partial_months: tuple[str, ...]  # months whose expenses are incomplete (settlement without detail)


def reconcile(transactions: list[StoredTransaction], links: tuple[SettlementLink, ...]) -> tuple[ReconciliationResult, ...]:
    results: list[ReconciliationResult] = []
    for link in links:
        card = [t for t in transactions if t.source_id == link.card_source_id and t.cycle]
        net: dict[tuple[str, str], int] = defaultdict(int)
        for t in card:
            if t.kind in (Kind.EXPENSE, Kind.REFUND):
                net[(t.cycle, t.currency)] -= t.amount_agorot  # type: ignore[index]
        sett: dict[tuple[str, str], list[StoredTransaction]] = defaultdict(list)
        for t in transactions:
            if t.source_id == link.checking_source_id and t.kind == Kind.SETTLEMENT and t.cycle:
                sett[(t.cycle, t.currency)].append(t)
        for key in sorted(set(net) | set(sett)):
            cycle = key[0]
            settlements = sett.get(key, [])
            settled = -sum(s.amount_agorot for s in settlements)
            if key in net:
                if not settlements:
                    status, gap = "open", 0
                else:
                    gap = settled - net[key]
                    status = "matched" if gap == 0 else "gap"
                results.append(ReconciliationResult(cycle, link.card_source_id, status,
                                                    tuple(s.id for s in settlements), settled, net[key], gap, ()))
            else:
                months = tuple(sorted({s.txn_date.strftime("%Y-%m") for s in settlements}))
                results.append(ReconciliationResult(cycle, link.card_source_id, "unmatched_no_detail",
                                                    tuple(s.id for s in settlements), settled, 0, settled, months))
    return tuple(results)
