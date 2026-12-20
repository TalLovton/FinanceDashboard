"""B1 date parsing: ISO, Israeli DD/MM/YYYY and DD.MM.YYYY, real Excel cells; ambiguity is an error."""
import time
from datetime import UTC, date, datetime, timedelta, timezone

import pytest

from services.domain.dates import ACCOUNTING_TZ, accounting_date, parse_date
from services.domain.errors import DateParseError


@pytest.mark.parametrize(
    "text, expected",
    [
        ("2026-12-15", date(2026, 12, 15)),
        ("15/12/2026", date(2026, 12, 15)),
        ("15.12.2026", date(2026, 12, 15)),
        ("5/1/2026", date(2026, 1, 5)),
        ("  01.02.2026 ", date(2026, 2, 1)),
        ("2028-02-29", date(2028, 2, 29)),
        ("29/02/2028", date(2028, 2, 29)),
    ],
)
def test_parse_date_text(text: str, expected: date) -> None:
    assert parse_date(text) == expected


def test_parse_date_excel_cells() -> None:
    assert parse_date(datetime(2026, 12, 15, 0, 0)) == date(2026, 12, 15)
    assert parse_date(date(2026, 12, 15)) == date(2026, 12, 15)
    assert type(parse_date(datetime(2026, 12, 15, 0, 0))) is date


@pytest.mark.parametrize("text", ["31/02/2026", "29/02/2026", "2026-02-30", "32.01.2026", "00.01.2026", "15/13/2026"])
def test_parse_date_invalid_calendar_dates(text: str) -> None:
    with pytest.raises(DateParseError):
        parse_date(text)


@pytest.mark.parametrize("text", ["", "   ", "2026/12/05", "5-12-26", "05/12/26", "12/05", "Dec 5 2026", "2026-1-5x", "20261205"])
def test_parse_date_ambiguous_or_unknown_is_error(text: str) -> None:
    with pytest.raises(DateParseError):
        parse_date(text)


def test_parse_date_rejects_non_date_types() -> None:
    for bad in (None, 20261205, 1.5, True):
        with pytest.raises(DateParseError):
            parse_date(bad)  # type: ignore[arg-type]


def test_accounting_timezone_constant() -> None:
    assert ACCOUNTING_TZ == "Asia/Jerusalem"


# ---- M5: accounting date from an instant (travel timezone, clock changes) -----------------------
def test_accounting_date_uses_israel_time_not_the_host_zone(monkeypatch) -> None:
    instant = datetime(2026, 12, 14, 22, 30, tzinfo=UTC)  # 00:30 on the 15th in Israel (UTC+2)
    for host_tz in ("America/New_York", "Asia/Tokyo", "UTC"):  # a laptop abroad must not move the date
        monkeypatch.setenv("TZ", host_tz)
        time.tzset()
        assert accounting_date(instant) == date(2026, 12, 15)
    # the same instant written in a traveller's own offset is the same accounting day
    assert accounting_date(instant.astimezone(timezone(timedelta(hours=-5)))) == date(2026, 12, 15)


def test_accounting_date_around_both_clock_changes() -> None:
    # spring forward: Friday 2026-03-27 02:00 local (= 00:00 UTC) jumps to 03:00, so the day boundary moves 22:00Z -> 21:00Z
    assert accounting_date(datetime(2026, 3, 26, 21, 59, tzinfo=UTC)) == date(2026, 3, 26)   # 23:59 winter
    assert accounting_date(datetime(2026, 3, 26, 22, 0, tzinfo=UTC)) == date(2026, 3, 27)    # 00:00 winter
    assert accounting_date(datetime(2026, 3, 27, 20, 59, tzinfo=UTC)) == date(2026, 3, 27)   # 23:59 summer
    assert accounting_date(datetime(2026, 3, 27, 21, 0, tzinfo=UTC)) == date(2026, 3, 28)    # 00:00 summer
    # fall back: Sunday 2026-10-25 02:00 -> 01:00 (UTC+3 -> UTC+2)
    assert accounting_date(datetime(2026, 10, 24, 20, 59, tzinfo=UTC)) == date(2026, 10, 24)  # 23:59 summer
    assert accounting_date(datetime(2026, 10, 24, 21, 0, tzinfo=UTC)) == date(2026, 10, 25)   # 00:00 summer
    assert accounting_date(datetime(2026, 10, 25, 21, 59, tzinfo=UTC)) == date(2026, 10, 25)  # 23:59 winter
    assert accounting_date(datetime(2026, 10, 25, 22, 0, tzinfo=UTC)) == date(2026, 10, 26)   # 00:00 winter


def test_accounting_date_rejects_naive_datetimes() -> None:
    with pytest.raises(ValueError):
        accounting_date(datetime(2026, 12, 15, 12, 0))
