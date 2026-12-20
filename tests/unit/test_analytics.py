"""M1c metrics: T03 (December), T05 (card filter), refunds, exclusions, rounding."""
from datetime import date

from services.domain import analytics as an
from services.domain.models import Kind
from services.domain.periods import comparable, month_window

from conftest import AS_OF, C1, EXPECTED, MONTH, row


def _txns(repo):
    return repo.list_all()


def test_t03_december_metrics(loaded):
    t = _txns(loaded)
    w = month_window(MONTH, AS_OF)
    c = comparable(w)
    e = an.expense_total(t, w)
    prior = an.expense_total(t, c.prior)
    assert e == EXPECTED["expense"]
    assert prior == EXPECTED["priorComparable"]
    assert an.change_tenths(an.expense_total(t, c.current), prior) == round(EXPECTED["changePct"] * 10)
    assert an.average_daily(e, w.days) == EXPECTED["averageDaily"]
    assert an.net_cashflow(t, w, {"B1"}) == EXPECTED["netCashflow"]
    assert an.actual_income(t, w) == EXPECTED["actualIncome"]


def test_t05_card_filter_and_breakdown(loaded):
    t = _txns(loaded)
    w = month_window(MONTH, AS_OF)
    assert an.card_net(t, w, {"C1"}) == EXPECTED["cardNet"]
    assert an.expense_total(t, w, {"C1"}) == EXPECTED["cardNet"]
    bd = an.category_breakdown(t, w)
    assert sum(r["amountAgorot"] for r in bd) == EXPECTED["expense"]
    by = {r["category"]: r["amountAgorot"] for r in bd}
    assert by == {"housing": 480000, "groceries": 35000, "dining": 40000, "transport": 10000,
                  "subscriptions": 6000, "shopping": 25000}
    assert sum(r["pctTenths"] for r in bd) in range(995, 1006)


def test_settlements_savings_and_pending_are_not_expense(repo, clock):
    from services.domain.ledger import commit_import
    from services.domain.models import Status

    from conftest import preview_of

    rows = [
        row("a", amount=-1000), row("b", kind=Kind.SETTLEMENT, amount=-5000), row("c", kind=Kind.SAVINGS, amount=-7000),
        row("d", kind=Kind.TRANSFER, amount=-900), row("e", amount=-300, status=Status.PENDING),
        row("f", kind=Kind.REFUND, amount=400),
    ]
    commit_import(preview_of(rows), repo, clock)
    w = month_window("2026-12", date(2026, 12, 15))
    assert an.expense_total(repo.list_all(), w) == 600  # 1000 - 400 refund


def test_refund_reduces_expense_by_posting_date(repo, clock):
    from services.domain.ledger import commit_import

    from conftest import preview_of

    commit_import(preview_of([row("a", day=date(2026, 11, 20), amount=-1000),
                              row("r", day=date(2026, 12, 3), kind=Kind.REFUND, amount=1000)]), repo, clock)
    t = repo.list_all()
    assert an.expense_total(t, month_window("2026-11", AS_OF)) == 1000
    assert an.expense_total(t, month_window("2026-12", AS_OF)) == -1000


def test_change_no_base_and_rounding():
    assert an.change_tenths(100, 0) is None
    assert an.change_tenths(100, -5) is None
    assert an.change_tenths(1005, 1000) == 5   # 0.5% -> 5 tenths
    assert an.change_tenths(3001, 3000) == 0   # 0.033% -> 0.0
    assert an.change_tenths(2001, 2000) == 1   # exactly 0.05% rounds half-up to 0.1
    assert an.change_tenths(500, 1000) == -500


def test_average_daily_half_up():
    assert an.average_daily(10, 4) == 3   # 2.5 -> 3
    assert an.average_daily(0, 15) == 0


def test_breakdown_hides_percent_when_expense_not_positive():
    from services.domain.ports import StoredTransaction  # noqa: F401

    assert an.pct_tenths(5, 0) is None
    assert an.pct_tenths(5, -3) is None
    assert an.pct_tenths(1, 3) == 333


def test_bank_balance_never_inferred(loaded):
    assert an.bank_balance(loaded.list_all()) is None
    assert EXPECTED["bankBalance"] is None


# ---- M5 edge cases: cancellation, partial refund, savings withdrawal ----------------------------
def test_full_cancellation_nets_the_month_to_zero(repo, clock):
    from services.domain.ledger import commit_import

    from conftest import preview_of

    commit_import(preview_of([row("o", day=date(2026, 12, 2), amount=-8000),
                              row("c", day=date(2026, 12, 4), kind=Kind.REFUND, amount=8000)]), repo, clock)
    t = repo.list_all()
    assert an.expense_total(t, month_window("2026-12", AS_OF)) == 0
    assert an.category_breakdown(t, month_window("2026-12", AS_OF)) == []  # zero rows are not shown


def test_partial_refund_next_month_reduces_only_that_month(repo, clock):
    from services.domain.ledger import commit_import

    from conftest import preview_of

    commit_import(preview_of([row("o", day=date(2026, 11, 20), amount=-10000),
                              row("r", day=date(2026, 12, 3), kind=Kind.REFUND, amount=2500)]), repo, clock)
    t = repo.list_all()
    assert an.expense_total(t, month_window("2026-11", AS_OF)) == 10000  # November is not rewritten
    assert an.expense_total(t, month_window("2026-12", AS_OF)) == -2500


def test_savings_withdrawal_reduces_confirmed_savings_and_is_not_income(repo, clock):
    from services.domain.ledger import commit_import

    from conftest import preview_of

    commit_import(preview_of([row("s1", source=C1, kind=Kind.SAVINGS, amount=-200000, day=date(2026, 12, 2)),
                              row("s2", source=C1, kind=Kind.SAVINGS, amount=50000, day=date(2026, 12, 9))]),
                  repo, clock)
    t = repo.list_all()
    w = month_window("2026-12", AS_OF)
    assert an.savings_confirmed(t, w) == 150000      # 2,000 saved, 500 withdrawn
    assert an.actual_income(t, w) == 0               # a withdrawal is not income
    assert an.expense_total(t, w) == 0               # and neither leg is an expense


def test_savings_unknown_when_no_savings_row_was_ever_tracked(repo, clock):
    from services.domain.ledger import commit_import

    from conftest import preview_of

    commit_import(preview_of([row("a", amount=-1000)]), repo, clock)
    assert an.savings_confirmed(repo.list_all(), month_window("2026-12", AS_OF)) is None
