"""Format-neutral raw table produced by the readers. Cell contents are untrusted data."""
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal

from services.domain.errors import FileImportError


@dataclass(frozen=True, slots=True)
class FormulaCell:
    """A spreadsheet formula. Never evaluated; any row containing one is a row error."""

    text: str


Cell = str | int | Decimal | date | datetime | FormulaCell | None


@dataclass(frozen=True, slots=True)
class RawRow:
    row_number: int  # 1-based line/row in the source file (header is row 1)
    cells: dict[str, Cell]


@dataclass(frozen=True, slots=True)
class RawTable:
    header: tuple[str, ...]
    rows: tuple[RawRow, ...]


def check_header(names: list[str]) -> tuple[str, ...]:
    header = tuple(n.strip() for n in names)
    if not any(header):
        raise FileImportError("empty_file", "The file has no header row.")
    named = [h for h in header if h]
    if len(set(named)) != len(named):
        raise FileImportError("duplicate_header", "The header row has duplicate column names.")
    return header
