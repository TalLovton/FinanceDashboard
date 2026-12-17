"""Money parsing. Amounts are integer agorot; Decimal is used only to parse text, never stored."""
import numbers
import re
from decimal import Decimal, InvalidOperation

from services.domain.errors import AmountError

MAX_AGOROT = 2**53 - 1  # JSON-safe integer bound (docs/02-Engineering.md)

_STRIP = dict.fromkeys(
    [0x200E, 0x200F, 0x202A, 0x202B, 0x202C, 0x202D, 0x202E, 0x2066, 0x2067, 0x2068, 0x2069, 0xFEFF, 0x20AA]
)
_PLAIN = re.compile(r"[+-]?[0-9]+(\.[0-9]{1,2})?", re.ASCII)
_GROUPED = re.compile(r"[+-]?[0-9]{1,3}(,[0-9]{3})+(\.[0-9]{1,2})?", re.ASCII)


def parse_amount(value: object) -> int:
    """Parse an amount into integer agorot, or raise AmountError.

    Accepts text such as `-4500`, `4,500.00`, `₪ 1,234.5`, Unicode minus, RTL/LRM marks and spaces,
    and numeric cell values (int / Decimal / other real numbers, converted through their exact repr).
    Rejects empty, NaN/inf, more than 2 decimal places, non-numeric text and |x| > 2**53-1 agorot.
    """
    if isinstance(value, bool) or value is None:
        raise AmountError("amount is missing or not a number")
    if isinstance(value, str):
        text = "".join(value.translate(_STRIP).split()).replace("−", "-")
        if not text:
            raise AmountError("amount is empty")
        if not (_PLAIN.fullmatch(text) or _GROUPED.fullmatch(text)):
            raise AmountError("amount is not a plain decimal with at most 2 decimal places")
        dec = Decimal(text.replace(",", ""))
    elif isinstance(value, Decimal):
        dec = value
    elif isinstance(value, int):
        dec = Decimal(value)
    elif isinstance(value, numbers.Real):
        dec = Decimal(repr(value))
    else:
        raise AmountError("amount has an unsupported type")
    if not dec.is_finite():
        raise AmountError("amount is not finite")
    agorot = dec.scaleb(2)
    if agorot != agorot.to_integral_value():
        raise AmountError("amount has more than 2 decimal places")
    try:
        result = int(agorot)
    except (InvalidOperation, ValueError, OverflowError) as exc:  # pragma: no cover - defensive
        raise AmountError("amount is out of range") from exc
    if abs(result) > MAX_AGOROT:
        raise AmountError("amount exceeds the safe integer limit")
    return result
