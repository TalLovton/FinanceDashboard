"""Month windows, comparable prior windows and coverage checks. Pure date math on Asia/Jerusalem accounting dates."""
import calendar
from dataclasses import dataclass
from datetime import date, timedelta


@dataclass(frozen=True, slots=True)
class Window:
    """Inclusive date range inside one calendar month. `closed` means the whole calendar month."""

    start: date
    end: date
    closed: bool

    @property
    def days(self) -> int:
        return (self.end - self.start).days + 1


@dataclass(frozen=True, slots=True)
class Comparison:
    current: Window
    prior: Window
    cut: bool  # both windows were cut to the shorter common length


def _month_bounds(month: str) -> tuple[date, date]:
    y, m = int(month[:4]), int(month[5:7])
    return date(y, m, 1), date(y, m, calendar.monthrange(y, m)[1])


def month_key(d: date) -> str:
    return f"{d.year:04d}-{d.month:02d}"


def prev_month(month: str) -> str:
    first, _ = _month_bounds(month)
    return month_key(first - timedelta(days=1))


def month_window(month: str, as_of: date) -> Window:
    """Current month: day 1..as_of. Past month: the whole month. A future month is an error."""
    first, last = _month_bounds(month)
    if first > as_of:
        raise ValueError("month is after as_of")
    if last < as_of:  # as_of on the month's last day still counts as the open month
        return Window(first, last, True)
    return Window(first, as_of, False)


def comparable(win: Window) -> Comparison:
    """Comparable prior window.

    A closed month is compared in full with the full previous month. An open month is compared with the
    same number of days of the previous month; when the previous month is shorter, both windows are cut
    to the common length (the caller exposes the dates used).
    """
    pfirst, plast = _month_bounds(prev_month(month_key(win.start)))
    if win.closed:
        return Comparison(win, Window(pfirst, plast, True), False)
    n = min(win.days, (plast - pfirst).days + 1)
    cut = n < win.days
    cur = Window(win.start, win.start + timedelta(days=n - 1), False) if cut else win
    return Comparison(cur, Window(pfirst, pfirst + timedelta(days=n - 1), False), cut)


def covers(coverage: tuple[date, date], win: Window) -> bool:
    """True when a source's declared coverage range contains the whole window."""
    return coverage[0] <= win.start and win.end <= coverage[1]
