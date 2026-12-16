"""Import preview: parse a file into valid rows and per-row errors. No persistence or dedupe (M1b)."""
import hashlib

from services.domain.errors import FileImportError
from services.domain.models import ImportPreview, Source
from services.imports.csv_reader import read_csv
from services.imports.fixture_adapter import adapt_table
from services.imports.xlsx_reader import read_xlsx

SAMPLE_SIZE = 10


def build_preview(source: Source, file_bytes: bytes, filename: str, *, sheet: str | None = None) -> ImportPreview:
    """Bad rows go to `errors` with their row number; they never become zero and never hide valid rows."""
    name = filename.lower()
    if name.endswith(".csv"):
        table = read_csv(file_bytes)
    elif name.endswith(".xlsm"):
        raise FileImportError("macro_not_allowed", "Macro-enabled workbooks are not allowed.")
    elif name.endswith(".xlsx"):
        table = read_xlsx(file_bytes, sheet=sheet)
    else:
        raise FileImportError("unsupported_type", "Only .csv and .xlsx files are supported.")
    rows, errors = adapt_table(source, table)
    dates = [r.txn_date for r in rows]
    return ImportPreview(
        source_id=source.id,
        file_sha256=hashlib.sha256(file_bytes).hexdigest(),
        row_count=len(table.rows),
        rows=rows,
        errors=errors,
        sample=rows[:SAMPLE_SIZE],
        total_debit_agorot=-sum(r.amount_agorot for r in rows if r.amount_agorot < 0),
        total_credit_agorot=sum(r.amount_agorot for r in rows if r.amount_agorot > 0),
        coverage=(min(dates), max(dates)) if dates else None,
    )
