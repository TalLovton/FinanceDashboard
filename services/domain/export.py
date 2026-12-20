"""CSV export for the owner (Excel-friendly) and the restore format. Pure: no framework, no I/O.

The columns are the ones the fixture adapter reads, so an export can be imported again, one file per source.
Text cells are guarded against spreadsheet formula injection; amounts come from our own formatter and stay numeric.
The export id is derived, stable for a given store, and never an internal id.
"""
import csv
import hashlib
import io
from collections.abc import Iterable
from datetime import date

from services.domain.ports import StoredTransaction

EXPORT_HEADER = ("id", "source", "date", "kind", "alias", "category", "amount_ils", "currency", "status", "cycle")
EXPORT_MAX_ROWS = 50_000  # keeps the response far below the 6 MB Lambda payload limit
_FORMULA_START = frozenset("=+-@\t\r")
_UNCLASSIFIED = "unclassified"
_BOM = "\ufeff"


def guard_cell(text: str) -> str:
    """Prefix a single quote when the first non-space character could start a formula in Excel or Sheets."""
    stripped = text.lstrip(" ")
    if stripped and stripped[0] in _FORMULA_START:
        return "'" + text
    return text


def format_amount(agorot: int) -> str:
    """Signed shekels with exactly two decimals, by integer math."""
    sign = "-" if agorot < 0 else ""
    whole, frac = divmod(abs(agorot), 100)
    return f"{sign}{whole}.{frac:02d}"


def export_id(txn: StoredTransaction) -> str:
    """`X` + 20 hex chars derived from the stored reference hash: stable per store, reveals neither internal id."""
    return "X" + hashlib.sha256(("export|" + txn.source_ref_hash).encode()).hexdigest()[:20]


def select_rows(txns: Iterable[StoredTransaction], *, date_from: date | None, date_to: date | None,
                source_id: str | None) -> list[StoredTransaction]:
    rows = [t for t in txns
            if (date_from is None or t.txn_date >= date_from) and (date_to is None or t.txn_date <= date_to)
            and (source_id is None or t.source_id == source_id)]
    rows.sort(key=lambda t: (t.txn_date, export_id(t)))
    return rows


def _line(t: StoredTransaction) -> list[str]:
    return [export_id(t), guard_cell(t.source_id), t.txn_date.isoformat(), t.kind.value, guard_cell(t.merchant_alias),
            "" if t.category == _UNCLASSIFIED else guard_cell(t.category), format_amount(t.amount_agorot), t.currency,
            t.status.value, guard_cell(t.cycle or "")]


def csv_lines(rows: Iterable[StoredTransaction]) -> Iterable[bytes]:
    """The file as byte chunks (BOM + header first), for a streamed response."""
    buf = io.StringIO(newline="")
    writer = csv.writer(buf, lineterminator="\r\n")
    writer.writerow(EXPORT_HEADER)
    yield (_BOM + buf.getvalue()).encode("utf-8")
    for t in rows:
        buf.seek(0)
        buf.truncate()
        writer.writerow(_line(t))
        yield buf.getvalue().encode("utf-8")


def export_csv(txns: Iterable[StoredTransaction], *, date_from: date | None, date_to: date | None,
               source_id: str | None) -> bytes:
    return b"".join(csv_lines(select_rows(txns, date_from=date_from, date_to=date_to, source_id=source_id)))
