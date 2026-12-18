"""Date parsing. Accounting dates are naive dates in Asia/Jerusalem; timestamps are UTC (not handled here)."""
import re
from datetime import date, datetime
from zoneinfo import ZoneInfo

from services.domain.errors import DateParseError

ACCOUNTING_TZ = "Asia/Jerusalem"

_ISO = re.compile(r"([0-9]{4})-([0-9]{2})-([0-9]{2})", re.ASCII)
_IL = re.compile(r"([0-9]{1,2})([/.])([0-9]{1,2})\2([0-9]{4})", re.ASCII)


def parse_date(value: object) -> date:
    """Parse ISO `YYYY-MM-DD`, Israeli `DD/MM/YYYY` or `DD.MM.YYYY`, or a real Excel date cell.

    Anything else (2-digit years, `YYYY/MM/DD`, month names, numbers) is an error, never a guess.
    """
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if not isinstance(value, str):
        raise DateParseError("date must be text or a date cell")
    text = value.strip()
    if m := _ISO.fullmatch(text):
        y, mo, d = int(m[1]), int(m[2]), int(m[3])
    elif m := _IL.fullmatch(text):
        d, mo, y = int(m[1]), int(m[3]), int(m[4])
    else:
        raise DateParseError("unrecognized or ambiguous date format")
    try:
        return date(y, mo, d)
    except ValueError as exc:
        raise DateParseError("not a valid calendar date") from exc


_TZ = ZoneInfo(ACCOUNTING_TZ)


def accounting_date(instant: datetime) -> date:
    """The accounting day (Asia/Jerusalem) of an aware instant, whatever zone the host or the traveller is in."""
    if instant.tzinfo is None:
        raise ValueError("an aware datetime is required")
    return instant.astimezone(_TZ).date()
