"""Domain value types for imports. Frozen, typed, no framework dependencies."""
from dataclasses import dataclass
from datetime import date
from enum import StrEnum


class SourceKind(StrEnum):
    CHECKING = "checking"
    CARD = "card"


class Kind(StrEnum):
    INCOME = "income"
    EXPENSE = "expense"
    SAVINGS = "savings"
    SETTLEMENT = "settlement"
    REFUND = "refund"
    TRANSFER = "transfer"


class Status(StrEnum):
    POSTED = "posted"
    PENDING = "pending"


@dataclass(frozen=True, slots=True)
class Source:
    id: str
    kind: SourceKind
    alias: str
    currency: str


@dataclass(frozen=True, slots=True)
class ParsedRow:
    row_number: int
    external_id: str
    source_id: str
    txn_date: date
    kind: Kind
    merchant_alias: str
    source_category: str | None
    amount_agorot: int  # signed: negative = debit, positive = credit
    currency: str
    status: Status
    cycle: str | None


@dataclass(frozen=True, slots=True)
class RowError:
    row_number: int
    field: str
    code: str
    message_en: str


@dataclass(frozen=True, slots=True)
class ImportPreview:
    source_id: str
    file_sha256: str
    row_count: int  # data rows read from the file: valid rows + rows with errors
    rows: tuple[ParsedRow, ...]  # all valid rows
    errors: tuple[RowError, ...]
    sample: tuple[ParsedRow, ...]  # first 10 valid rows
    total_debit_agorot: int  # sum of |negative amounts|, a positive magnitude
    total_credit_agorot: int  # sum of positive amounts
    coverage: tuple[date, date] | None  # (min, max) txn_date of valid rows
