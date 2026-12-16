"""Adapter for the SYNTHETIC fixture columns only.

Columns: id, source, date, kind, alias, category, amount_ils, currency, status, cycle.
This is NOT the Bank Hapoalim format. The real adapter will live beside this module once redacted
samples exist. All cell text is untrusted data: it is parsed, never evaluated or formatted.
"""
from services.domain.dates import parse_date
from services.domain.errors import AmountError, DateParseError, FileImportError
from services.domain.models import Kind, ParsedRow, RowError, Source, Status
from services.domain.money import parse_amount
from services.imports.table import FormulaCell, RawRow, RawTable

REQUIRED_COLUMNS = ("id", "source", "date", "kind", "alias", "amount_ils", "currency", "status")


def _text(value: object) -> str:
    return "" if value is None else str(value).strip()


def _error(row: RawRow, field: str, code: str, message: str) -> RowError:
    return RowError(row.row_number, field, code, message)


def _adapt_row(source: Source, row: RawRow) -> ParsedRow | RowError:
    c = row.cells
    for name, value in c.items():
        if isinstance(value, FormulaCell):
            return _error(row, name, "formula_not_allowed", "Formula cells are not allowed in imported columns.")
    ext_id = _text(c.get("id"))
    if not ext_id:
        return _error(row, "id", "missing_id", "Transaction id is missing.")
    if _text(c.get("source")) != source.id:
        return _error(row, "source", "source_mismatch", "Row source does not match the selected source.")
    try:
        txn_date = parse_date(c.get("date"))
    except DateParseError as exc:
        return _error(row, "date", "invalid_date", str(exc))
    try:
        kind = Kind(_text(c.get("kind")))
    except ValueError:
        return _error(row, "kind", "invalid_kind", "Unknown transaction kind.")
    try:
        status = Status(_text(c.get("status")))
    except ValueError:
        return _error(row, "status", "invalid_status", "Unknown status.")
    try:
        amount = parse_amount(c.get("amount_ils"))
    except AmountError as exc:
        return _error(row, "amount_ils", "invalid_amount", str(exc))
    currency = _text(c.get("currency"))
    if not currency:
        return _error(row, "currency", "missing_currency", "Currency is missing.")
    if currency != source.currency:
        return _error(row, "currency", "currency_mismatch", "Currency does not match the source currency.")
    return ParsedRow(
        row_number=row.row_number,
        external_id=ext_id,
        source_id=source.id,
        txn_date=txn_date,
        kind=kind,
        merchant_alias=_text(c.get("alias")),
        source_category=_text(c.get("category")) or None,
        amount_agorot=amount,
        currency=currency,
        status=status,
        cycle=_text(c.get("cycle")) or None,
    )


def adapt_table(source: Source, table: RawTable) -> tuple[tuple[ParsedRow, ...], tuple[RowError, ...]]:
    missing = [c for c in REQUIRED_COLUMNS if c not in table.header]
    if missing:
        raise FileImportError("missing_columns", f"Missing required columns: {', '.join(missing)}.")
    rows: list[ParsedRow] = []
    errors: list[RowError] = []
    for raw in table.rows:
        result = _adapt_row(source, raw)
        (errors if isinstance(result, RowError) else rows).append(result)  # type: ignore[arg-type]
    return tuple(rows), tuple(errors)
