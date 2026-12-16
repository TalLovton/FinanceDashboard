"""Shared helpers for unit tests (synthetic data only)."""
from __future__ import annotations

import io
from pathlib import Path

import openpyxl
import pytest

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"
HEADER = ["id", "source", "date", "kind", "alias", "category", "amount_ils", "currency", "status", "cycle"]


@pytest.fixture
def fixtures_dir() -> Path:
    return FIXTURES


@pytest.fixture
def make_xlsx():
    """Build an in-memory xlsx. `sheets` maps sheet name -> list of rows (first row is the header)."""

    def build(sheets: dict[str, list[list[object]]]) -> bytes:
        wb = openpyxl.Workbook()
        wb.remove(wb.active)
        for name, rows in sheets.items():
            ws = wb.create_sheet(name)
            for row in rows:
                ws.append(row)
        buf = io.BytesIO()
        wb.save(buf)
        return buf.getvalue()

    return build


def csv_bytes(rows: list[list[str]], delimiter: str = ",", encoding: str = "utf-8") -> bytes:
    return "\n".join(delimiter.join(r) for r in rows).encode(encoding)


# ---- M1b helpers -----------------------------------------------------------------------------
from datetime import UTC, date, datetime  # noqa: E402

from services.domain.models import Kind, ParsedRow, Source, SourceKind, Status  # noqa: E402
from services.imports.preview import build_preview  # noqa: E402

B1 = Source("B1", SourceKind.CHECKING, "bank", "ILS")
C1 = Source("C1", SourceKind.CARD, "card", "ILS")
SOURCES = {"B1": B1, "C1": C1}


@pytest.fixture
def repo():
    from services.adapters.sqlite_repo import SqliteRepository

    r = SqliteRepository.memory()
    yield r
    r.close()


@pytest.fixture
def clock():
    return lambda: datetime(2026, 12, 15, 12, 0, tzinfo=UTC)


def fixture_preview(name: str, source: Source | None = None, *, reverse: bool = False):
    """Preview a fixture file; `reverse` rebuilds the file with data rows in reverse order (new sha256)."""
    path = FIXTURES / name
    data = path.read_bytes()
    src = source or (B1 if name.startswith("bank") else C1)
    if reverse:
        if name.endswith(".csv"):
            lines = data.decode("utf-8-sig").splitlines()
            data = "\n".join([lines[0], *reversed(lines[1:])]).encode("utf-8")
        else:
            ws = openpyxl.load_workbook(io.BytesIO(data)).active
            rows = list(ws.iter_rows(values_only=True))
            wb = openpyxl.Workbook()
            for row in [rows[0], *reversed(rows[1:])]:
                wb.active.append(list(row))
            buf = io.BytesIO()
            wb.save(buf)
            data = buf.getvalue()
    return build_preview(src, data, name)


def row(ext_id: str, *, source: Source = C1, day: date = date(2026, 12, 1), kind: Kind = Kind.EXPENSE,
        alias: str = "חנות", category: str | None = None, amount: int = -1000, status: Status = Status.POSTED,
        cycle: str | None = None, n: int = 2) -> ParsedRow:
    return ParsedRow(n, ext_id, source.id, day, kind, alias, category, amount, source.currency, status, cycle)


def preview_of(rows: list[ParsedRow], source: Source = C1, sha: str = "x"):
    from services.domain.models import ImportPreview

    return ImportPreview(source.id, sha, len(rows), tuple(rows), (), tuple(rows[:10]), 0, 0, None)
