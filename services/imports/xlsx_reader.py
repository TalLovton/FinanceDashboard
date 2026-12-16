"""XLSX reader (openpyxl read-only, formulas kept as text and never evaluated)."""
import io
import zipfile

import openpyxl

from services.domain.errors import FileImportError
from services.imports.limits import MAX_BYTES, MAX_ROWS, MAX_UNCOMPRESSED_BYTES
from services.imports.table import Cell, FormulaCell, RawRow, RawTable, check_header


OLE2_MAGIC = bytes.fromhex("D0CF11E0A1B11AE1")


def _cell_value(cell: object) -> Cell:
    value = getattr(cell, "value", None)
    if getattr(cell, "data_type", None) == "f":
        return FormulaCell(str(value))
    return value  # text, dates and numbers; amounts are parsed exactly later by parse_amount


def read_xlsx(data: bytes, *, sheet: str | None = None) -> RawTable:
    if len(data) > MAX_BYTES:
        raise FileImportError("file_too_large", "The file is larger than 10 MB.")
    if data.startswith(OLE2_MAGIC):  # password-protected OOXML is wrapped in an OLE2 container
        raise FileImportError("encrypted_file", "Password-protected files are not supported.")
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            names = [i.filename.lower() for i in zf.infolist()]
            if any(n.endswith("vbaproject.bin") for n in names):
                raise FileImportError("macro_not_allowed", "Workbooks with macros are not allowed.")
            if any(n.startswith("xl/externallinks/") for n in names):
                raise FileImportError("external_link_not_allowed", "Workbooks with external links are not allowed.")
            if sum(i.file_size for i in zf.infolist()) > MAX_UNCOMPRESSED_BYTES:
                raise FileImportError("file_too_large", "The file expands to more than the allowed size.")
        wb = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=False)
    except FileImportError:
        raise
    except Exception as exc:  # corrupt, password-protected, not a zip...
        raise FileImportError("corrupt_file", "The file is not a readable XLSX workbook.") from exc
    try:
        names = wb.sheetnames
        if sheet is None:
            if len(names) != 1:
                raise FileImportError("sheet_required", "The workbook has several sheets; choose one explicitly.")
            sheet = names[0]
        elif sheet not in names:
            raise FileImportError("sheet_not_found", "The chosen sheet does not exist.")
        header: tuple[str, ...] | None = None
        rows: list[RawRow] = []
        for number, row in enumerate(wb[sheet].iter_rows(), start=1):
            cells = [_cell_value(c) for c in row]
            if all(c is None or (isinstance(c, str) and not c.strip()) for c in cells):
                continue
            if header is None:
                header = check_header([str(c) if c is not None else "" for c in cells])
                continue
            rows.append(RawRow(number, {h: cells[i] if i < len(cells) else None for i, h in enumerate(header) if h}))
            if len(rows) > MAX_ROWS:
                raise FileImportError("too_many_rows", "The sheet has more than 25,000 rows.")
        if header is None:
            raise FileImportError("empty_file", "The sheet is empty.")
        return RawTable(tuple(h for h in header if h), tuple(rows))
    finally:
        wb.close()
