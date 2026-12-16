"""M1b docs/02 item 2: macro, external link and encrypted workbooks are rejected with stable codes."""
import io
import zipfile

import pytest

from services.domain.errors import FileImportError
from services.imports.preview import build_preview
from services.imports.xlsx_reader import read_xlsx

from conftest import C1, HEADER


@pytest.fixture
def good(make_xlsx):
    return make_xlsx({"S": [HEADER, ["C1-1", "C1", "2026-12-01", "expense", "x", "", "-1", "ILS", "posted", ""]]})


def _with_entry(data: bytes, name: str, payload: bytes = b"x") -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(data)) as src, zipfile.ZipFile(out, "w") as dst:
        for item in src.infolist():
            dst.writestr(item, src.read(item.filename))
        dst.writestr(name, payload)
    return out.getvalue()


def test_clean_workbook_still_reads(good):
    assert len(read_xlsx(good).rows) == 1


def test_macro_rejected(good):
    with pytest.raises(FileImportError) as e:
        read_xlsx(_with_entry(good, "xl/vbaProject.bin"))
    assert e.value.code == "macro_not_allowed"


def test_xlsm_extension_rejected(good):
    with pytest.raises(FileImportError) as e:
        build_preview(C1, good, "book.xlsm")
    assert e.value.code == "macro_not_allowed"


def test_external_link_rejected(good):
    with pytest.raises(FileImportError) as e:
        read_xlsx(_with_entry(good, "xl/externalLinks/externalLink1.xml", b"<externalLink/>"))
    assert e.value.code == "external_link_not_allowed"


def test_encrypted_rejected():
    ole = bytes.fromhex("D0CF11E0A1B11AE1") + b"\x00" * 512
    with pytest.raises(FileImportError) as e:
        read_xlsx(ole)
    assert e.value.code == "encrypted_file"


def test_garbage_is_still_corrupt():
    with pytest.raises(FileImportError) as e:
        read_xlsx(b"not a zip")
    assert e.value.code == "corrupt_file"
