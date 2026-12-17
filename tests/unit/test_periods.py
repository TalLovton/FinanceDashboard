"""M1c periods and coverage: edge cases from docs/05-Acceptance.md (time ranges)."""
from datetime import date

import pytest

from services.domain.periods import Window, comparable, covers, month_window

from conftest import AS_OF, MONTH


def test_current_month_runs_from_day_one_to_as_of():
    w = month_window(MONTH, AS_OF)
    assert (w.start, w.end, w.days, w.closed) == (date(2026, 12, 1), AS_OF, 15, False)


def test_closed_month_is_full():
    w = month_window("2026-11", AS_OF)
    assert (w.start, w.end, w.days, w.closed) == (date(2026, 11, 1), date(2026, 11, 30), 30, True)


def test_future_month_rejected():
    with pytest.raises(ValueError):
        month_window("2027-01", AS_OF)


def test_t03_comparable_window_same_day_count():
    c = comparable(month_window(MONTH, AS_OF))
    assert (c.prior.start, c.prior.end) == (date(2026, 11, 1), date(2026, 11, 15))
    assert not c.cut


def test_31_march_vs_short_february_cuts_both():
    c = comparable(month_window("2027-03", date(2027, 3, 31)))
    assert (c.current.end, c.prior.end, c.cut) == (date(2027, 3, 28), date(2027, 2, 28), True)
    assert c.current.days == c.prior.days == 28


def test_31_march_vs_leap_february_2028():
    c = comparable(month_window("2028-03", date(2028, 3, 31)))
    assert (c.current.end, c.prior.end) == (date(2028, 3, 29), date(2028, 2, 29))


def test_year_boundary_prior_is_december():
    c = comparable(month_window("2027-01", date(2027, 1, 20)))
    assert (c.prior.start, c.prior.end) == (date(2026, 12, 1), date(2026, 12, 20))


def test_first_day_of_month_compares_one_day():
    c = comparable(month_window("2026-12", date(2026, 12, 1)))
    assert c.current.days == 1 and c.prior.start == c.prior.end == date(2026, 11, 1)


def test_closed_months_compared_in_full():
    c = comparable(month_window("2027-03", date(2027, 4, 10)))
    assert (c.current.days, c.prior.days, c.cut) == (31, 28, False)


def test_partial_coverage_is_detected():
    w = month_window("2026-09", AS_OF)
    assert not covers((date(2026, 9, 15), AS_OF), w)  # starts mid-month
    assert covers((date(2026, 9, 15), AS_OF), month_window("2026-10", AS_OF))
    assert isinstance(w, Window)
