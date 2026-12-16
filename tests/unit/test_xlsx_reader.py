"""B3 XLSX reader: date cells, text dates, formulas never evaluated, sheet selection, limits."""
from datetime import datetime

import pytest

from services.domain.errors import FileImportError
from services.imports.limits import MAX_ROWS
from services.imports.table import FormulaCell
from services.imports.xlsx_reader import read_xlsx

HDR = ["id", "date", "amount_ils"]


def test_reads_date_cells_and_text_dates(make_xlsx) -> None:
    data = make_xlsx({"S": [HDR, ["A1", datetime(2026, 12, 15), -60], ["A2", "15/12/2026", -5]]})
    table = read_xlsx(data)
    assert table.header == tuple(HDR)
    assert table.rows[0].cells["date"] == datetime(2026, 12, 15)
    assert table.rows[1].cells["date"] == "15/12/2026"
    assert table.rows[0].row_number == 2


def test_formula_cell_is_marked_and_not_evaluated(make_xlsx) -> None:
    data = make_xlsx({"S": [HDR, ["A1", "2026-12-15", "=1+1"], ["A2", "2026-12-15", -5]]})
    table = read_xlsx(data)
    cell = table.rows[0].cells["amount_ils"]
    assert isinstance(cell, FormulaCell)
    assert cell.text == "=1+1"
    assert table.rows[1].cells["amount_ils"] == -5


def test_multi_sheet_requires_explicit_selection(make_xlsx) -> None:
    data = make_xlsx({"One": [HDR, ["A1", "2026-12-15", -1]], "Two": [HDR, ["B1", "2026-12-15", -2]]})
    with pytest.raises(FileImportError) as exc:
        read_xlsx(data)
    assert exc.value.code == "sheet_required"
    assert read_xlsx(data, sheet="Two").rows[0].cells["id"] == "B1"
    with pytest.raises(FileImportError) as exc:
        read_xlsx(data, sheet="Nope")
    assert exc.value.code == "sheet_not_found"


def test_single_sheet_needs_no_selection(make_xlsx) -> None:
    assert len(read_xlsx(make_xlsx({"Only": [HDR, ["A1", "2026-12-15", -1]]})).rows) == 1


def test_empty_sheet_is_file_error(make_xlsx) -> None:
    with pytest.raises(FileImportError) as exc:
        read_xlsx(make_xlsx({"S": []}))
    assert exc.value.code == "empty_file"


def test_duplicate_header_is_file_error(make_xlsx) -> None:
    with pytest.raises(FileImportError) as exc:
        read_xlsx(make_xlsx({"S": [["id", "id"], ["A", "B"]]}))
    assert exc.value.code == "duplicate_header"


def test_too_many_rows(make_xlsx) -> None:
    rows = [HDR] + [["A", "2026-12-15", -1]] * (MAX_ROWS + 1)
    with pytest.raises(FileImportError) as exc:
        read_xlsx(make_xlsx({"S": rows}))
    assert exc.value.code == "too_many_rows"


def test_not_an_xlsx_is_file_error() -> None:
    with pytest.raises(FileImportError) as exc:
        read_xlsx(b"this is not a zip file")
    assert exc.value.code == "corrupt_file"
