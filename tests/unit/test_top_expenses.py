"""M1c top expenses: T07 plus 14-expense cap and ordering."""
from datetime import date

from services.domain.ledger import commit_import
from services.domain.models import Kind
from services.domain.periods import month_window
from services.domain.top_expenses import top_expenses

from conftest import AS_OF, EXPECTED, MONTH, preview_of, row


def test_t07_eight_expenses_rent_first(loaded):
    top = top_expenses(loaded.list_all(), month_window(MONTH, AS_OF))
    assert len(top) == EXPECTED["topExpenseCount"]
    assert top[0]["amountAgorot"] == 450000 and top[0]["category"] == "housing"
    assert all(r["amountAgorot"] > 0 for r in top)
    assert {r["kind"] for r in top} == {"expense"}  # no refund, salary, settlement, savings


def test_cap_of_ten_with_fourteen_expenses(repo, clock):
    rows = [row(f"e{i}", day=date(2026, 12, 1 + i % 10), amount=-(1000 + i)) for i in range(14)]
    commit_import(preview_of(rows), repo, clock)
    top = top_expenses(repo.list_all(), month_window(MONTH, AS_OF))
    assert len(top) == 10
    assert [r["amountAgorot"] for r in top] == sorted((r["amountAgorot"] for r in top), reverse=True)


def test_ties_sorted_by_date_desc_then_stable_id(repo, clock):
    rows = [row("a", day=date(2026, 12, 2), amount=-500), row("b", day=date(2026, 12, 9), amount=-500),
            row("c", day=date(2026, 12, 9), amount=-500, alias="אחר"), row("r", kind=Kind.REFUND, amount=900)]
    commit_import(preview_of(rows), repo, clock)
    top = top_expenses(repo.list_all(), month_window(MONTH, AS_OF))
    assert [r["date"] for r in top] == [date(2026, 12, 9), date(2026, 12, 9), date(2026, 12, 2)]
    ids9 = [r["id"] for r in top[:2]]
    assert ids9 == sorted(ids9)


def test_source_filter(loaded):
    top = top_expenses(loaded.list_all(), month_window(MONTH, AS_OF), {"C1"})
    assert all(r["sourceId"] == "C1" for r in top) and top[0]["amountAgorot"] == 40000
