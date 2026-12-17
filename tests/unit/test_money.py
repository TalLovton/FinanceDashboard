"""B1 money parsing: text -> integer agorot via Decimal; bad input never becomes 0."""
import pytest

from services.domain.errors import AmountError
from services.domain.money import MAX_AGOROT, parse_amount


@pytest.mark.parametrize(
    "text, expected",
    [
        ("-4500", -450000),
        ("4,500.00", 450000),
        ("₪ 1,234.5", 123450),
        ("−4500", -450000),  # Unicode minus
        ("‏-300‎", -30000),  # RLM / LRM marks
        ("  14000  ", 1400000),
        ("0.01", 1),
        ("-0.99", -99),
        ("0", 0),
        ("-0", 0),
        ("-0.00", 0),
        ("1.10", 110),
    ],
)
def test_parse_amount_valid(text: str, expected: int) -> None:
    result = parse_amount(text)
    assert result == expected
    assert type(result) is int


@pytest.mark.parametrize("text", ["", "   ", "NaN", "nan", "inf", "-Infinity", "abc", "12abc", "1.234", "-0.001", "--5", "1.2.3", "₪", "1e3"])
def test_parse_amount_rejects_bad_input(text: str) -> None:
    with pytest.raises(AmountError):
        parse_amount(text)


def test_parse_amount_two_vs_three_decimals() -> None:
    assert parse_amount("1.23") == 123
    with pytest.raises(AmountError):
        parse_amount("1.234")
    # trailing zeros beyond 2 places are still an error: no silent rounding
    with pytest.raises(AmountError):
        parse_amount("1.230")


def test_parse_amount_boundaries() -> None:
    limit = 2**53 - 1
    assert MAX_AGOROT == limit
    assert parse_amount(f"{limit // 100}.{limit % 100:02d}") == limit
    assert parse_amount(f"-{limit // 100}.{limit % 100:02d}") == -limit
    over = limit + 1
    with pytest.raises(AmountError):
        parse_amount(f"{over // 100}.{over % 100:02d}")
    with pytest.raises(AmountError):
        parse_amount(f"-{over // 100}.{over % 100:02d}")


def test_parse_amount_accepts_numeric_cells() -> None:
    from decimal import Decimal

    assert parse_amount(-60) == -6000
    assert parse_amount(Decimal("-60.5")) == -6050
    with pytest.raises(AmountError):
        parse_amount(None)  # type: ignore[arg-type]
    with pytest.raises(AmountError):
        parse_amount(True)  # bool is not an amount
