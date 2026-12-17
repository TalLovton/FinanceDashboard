"""CSV reader: UTF-8 / UTF-8-BOM (auto) or explicit Windows-1255, delimiters , ; tab."""
import csv
import io

from services.domain.errors import FileImportError
from services.imports.limits import MAX_BYTES, MAX_ROWS
from services.imports.table import RawRow, RawTable, check_header

_DELIMITERS = (",", ";", "\t")


def _decode(data: bytes, encoding: str) -> str:
    if encoding == "auto":
        try:
            return data.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise FileImportError(
                "bad_encoding", "The file is not valid UTF-8. Choose Windows-1255 explicitly if that is its encoding."
            ) from exc
    if encoding not in ("utf-8", "utf-8-sig", "cp1255"):
        raise FileImportError("bad_encoding", f"Unsupported encoding choice: {encoding}")
    try:
        return data.decode("utf-8-sig" if encoding.startswith("utf-8") else encoding)
    except UnicodeDecodeError as exc:
        raise FileImportError("bad_encoding", f"The file cannot be decoded as {encoding}.") from exc


def _sniff(first_line: str) -> str:
    counts = {d: first_line.count(d) for d in _DELIMITERS}
    best = max(_DELIMITERS, key=lambda d: counts[d])
    return best if counts[best] else ","


def read_csv(data: bytes, *, encoding: str = "auto", delimiter: str | None = None) -> RawTable:
    if len(data) > MAX_BYTES:
        raise FileImportError("file_too_large", "The file is larger than 10 MB.")
    if data.count(b"\n") > MAX_ROWS + 2:
        raise FileImportError("too_many_rows", "The file has more than 25,000 rows.")
    text = _decode(data, encoding)
    if not text.strip():
        raise FileImportError("empty_file", "The file is empty.")
    if delimiter is not None and delimiter not in _DELIMITERS:
        raise FileImportError("bad_delimiter", "Delimiter must be comma, semicolon or tab.")
    first = next(line for line in text.splitlines() if line.strip())
    delim = delimiter or _sniff(first)
    reader = csv.reader(io.StringIO(text, newline=""), delimiter=delim)
    header: tuple[str, ...] | None = None
    rows: list[RawRow] = []
    for values in reader:
        number = reader.line_num
        if not any(v.strip() for v in values):
            continue
        if header is None:
            header = check_header(values)
            continue
        padded = list(values) + [""] * (len(header) - len(values))
        rows.append(RawRow(number, {h: v for h, v in zip(header, padded) if h}))
        if len(rows) > MAX_ROWS:
            raise FileImportError("too_many_rows", "The file has more than 25,000 rows.")
    if header is None:  # pragma: no cover - guarded by the empty check above
        raise FileImportError("empty_file", "The file is empty.")
    return RawTable(tuple(h for h in header if h), tuple(rows))
