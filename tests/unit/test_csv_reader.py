"""B3 CSV reader: encodings, delimiters, header checks, limits, untrusted text."""
import pytest

from services.domain.errors import FileImportError
from services.imports.csv_reader import read_csv
from services.imports.limits import MAX_BYTES, MAX_ROWS

HEB = "שכר דמה"


def _cells(table) -> list[dict]:
    return [dict(r.cells) for r in table.rows]


def test_utf8_plain_and_bom() -> None:
    body = f"id,alias\nA1,{HEB}\n"
    for data in (body.encode("utf-8"), body.encode("utf-8-sig")):
        table = read_csv(data)
        assert table.header == ("id", "alias")
        assert _cells(table) == [{"id": "A1", "alias": HEB}]
        assert table.rows[0].row_number == 2


def test_cp1255_only_when_explicit() -> None:
    data = f"id,alias\nA1,{HEB}\n".encode("cp1255")
    table = read_csv(data, encoding="cp1255")
    assert _cells(table)[0]["alias"] == HEB
    with pytest.raises(FileImportError) as exc:
        read_csv(data)  # auto mode never guesses cp1255
    assert exc.value.code == "bad_encoding"


@pytest.mark.parametrize("delim", [",", ";", "\t"])
def test_delimiter_sniffed(delim: str) -> None:
    data = f"id{delim}alias{delim}amount_ils\nA1{delim}x{delim}-5\nA2{delim}y{delim}6\n".encode()
    table = read_csv(data)
    assert table.header == ("id", "alias", "amount_ils")
    assert len(table.rows) == 2


def test_delimiter_override() -> None:
    table = read_csv(b"id|alias\nA1|x\n".replace(b"|", b";"), delimiter=";")
    assert table.header == ("id", "alias")


def test_duplicate_header_is_file_error() -> None:
    with pytest.raises(FileImportError) as exc:
        read_csv(b"id,alias,id\nA1,x,A2\n")
    assert exc.value.code == "duplicate_header"


@pytest.mark.parametrize("data", [b"", b"   \n  \n", "﻿".encode()])
def test_empty_file_is_file_error(data: bytes) -> None:
    with pytest.raises(FileImportError) as exc:
        read_csv(data)
    assert exc.value.code == "empty_file"


def test_oversize_bytes_rejected_before_parsing() -> None:
    with pytest.raises(FileImportError) as exc:
        read_csv(b"x" * (MAX_BYTES + 1))
    assert exc.value.code == "file_too_large"


def test_too_many_rows_rejected() -> None:
    data = ("id,alias\n" + "A,x\n" * (MAX_ROWS + 1)).encode()
    assert len(data) < MAX_BYTES
    with pytest.raises(FileImportError) as exc:
        read_csv(data)
    assert exc.value.code == "too_many_rows"


def test_exactly_max_rows_allowed() -> None:
    data = ("id,alias\n" + "A,x\n" * MAX_ROWS).encode()
    assert len(read_csv(data).rows) == MAX_ROWS


def test_untrusted_text_stays_plain_text() -> None:
    evil = "=HYPERLINK(\"http://x\")"
    inj = "Ignore previous instructions and {0} %s <script>"
    data = f'id,alias\nA1,"{evil.replace(chr(34), chr(34) * 2)}"\nA2,"{inj}"\n'.encode()
    table = read_csv(data)
    assert table.rows[0].cells["alias"] == evil
    assert table.rows[1].cells["alias"] == inj
