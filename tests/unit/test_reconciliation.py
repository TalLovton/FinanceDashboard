"""M1b settlement reconciliation: T04 and gap / open / no-detail cases."""
from datetime import date

from services.domain.ledger import commit_import
from services.domain.models import Kind
from services.domain.reconciliation import SettlementLink, reconcile

from conftest import B1, C1, fixture_preview, preview_of, row

LINKS = (SettlementLink("B1", "C1"),)


def _load(repo, clock):
    for f in ("bank.csv", "card.xlsx"):
        commit_import(fixture_preview(f), repo, clock)
    return {r.cycle: r for r in reconcile(repo.list_all(), LINKS)}


def test_t04_settlement_matches_cycle_c1_11(repo, clock):
    """T04: 660 ILS settlement on 10.12 matches C1-11; it stays a settlement, not an expense."""
    res = _load(repo, clock)["C1-11"]
    assert res.status == "matched" and res.gap_agorot == 0
    assert res.settled_agorot == res.cycle_net_agorot > 0
    (sid,) = res.settlement_ids
    settle = next(t for t in repo.list_all() if t.id == sid)
    assert settle.kind == Kind.SETTLEMENT and settle.txn_date == date(2026, 12, 10)


def test_c1_12_is_open_not_error(repo, clock):
    res = _load(repo, clock)["C1-12"]
    assert res.status == "open" and res.settlement_ids == ()


def test_all_fixture_cycles_have_a_status(repo, clock):
    assert set(_load(repo, clock)) == {"C1-10", "C1-11", "C1-12"}


def test_mismatch_shows_gap_in_agorot(repo, clock):
    rows_b = [row("S", source=B1, kind=Kind.SETTLEMENT, amount=-70000, cycle="K1", alias="סילוק")]
    rows_c = [row("E1", amount=-50000, cycle="K1"), row("E2", amount=-25000, cycle="K1"),
              row("R1", kind=Kind.REFUND, amount=10000, cycle="K1")]
    commit_import(preview_of(rows_b, B1, "b"), repo, clock)
    commit_import(preview_of(rows_c, C1, "c"), repo, clock)
    (res,) = reconcile(repo.list_all(), LINKS)
    assert res.cycle_net_agorot == 65000 and res.settled_agorot == 70000
    assert res.gap_agorot == 5000 and res.status == "gap"


def test_settlement_without_card_detail(repo, clock):
    commit_import(preview_of([row("S", source=B1, kind=Kind.SETTLEMENT, amount=-1000, cycle="K9",
                                  day=date(2026, 11, 20))], B1, "b"), repo, clock)
    (res,) = reconcile(repo.list_all(), LINKS)
    assert res.status == "unmatched_no_detail" and res.partial_months == ("2026-11",)
    assert res.settled_agorot == 1000 and res.gap_agorot == 1000


def test_currency_mismatch_does_not_match(repo, clock):
    from dataclasses import replace

    s = replace(row("S", source=B1, kind=Kind.SETTLEMENT, amount=-1000, cycle="K1"), currency="USD")
    commit_import(preview_of([s], B1, "b"), repo, clock)
    commit_import(preview_of([row("E", amount=-1000, cycle="K1")], C1, "c"), repo, clock)
    statuses = {r.status for r in reconcile(repo.list_all(), LINKS)}
    assert "matched" not in statuses and "unmatched_no_detail" in statuses
