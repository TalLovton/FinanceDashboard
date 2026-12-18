"""B3/B4 import preview on the synthetic fixtures. Covers T01 (partial): 14 + 17 rows, 31 distinct ids,
delta = 1 row, no reported balance. Expected totals are computed here from the raw files, never literals."""
import csv
import hashlib
import json
from datetime import date, datetime
from decimal import Decimal

import openpyxl
import pytest

from services.domain.errors import FileImportError
from services.domain.models import ImportPreview, Kind, Source, SourceKind
from services.imports.preview import build_preview

BANK = Source(id="B1", kind=SourceKind.CHECKING, alias="demo bank", currency="ILS")
CARD = Source(id="C1", kind=SourceKind.CARD, alias="demo card", currency="ILS")


def _raw_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def _raw_xlsx(path):
    ws = openpyxl.load_workbook(path, read_only=True).active
    it = iter(ws.values)
    keys = next(it)
    return [dict(zip(keys, r)) for r in it]


def _agorot(v) -> int:
    return int(Decimal(str(v)) * 100)


def _d(v) -> date:
    return v.date() if isinstance(v, datetime) else date.fromisoformat(str(v))


def _expected(raw):
    amounts = [_agorot(r["amount_ils"]) for r in raw]
    return {
        "debit": -sum(a for a in amounts if a < 0),
        "credit": sum(a for a in amounts if a > 0),
        "min": min(_d(r["date"]) for r in raw),
        "max": max(_d(r["date"]) for r in raw),
        "ids": [r["id"] for r in raw],
    }


@pytest.fixture
def previews(fixtures_dir):
    bank_b = (fixtures_dir / "bank.csv").read_bytes()
    card_b = (fixtures_dir / "card.xlsx").read_bytes()
    delta_b = (fixtures_dir / "delta.csv").read_bytes()
    return {
        "bank": build_preview(BANK, bank_b, "bank.csv"),
        "card": build_preview(CARD, card_b, "card.xlsx"),
        "delta": build_preview(CARD, delta_b, "delta.csv"),
        "bytes": {"bank": bank_b, "card": card_b, "delta": delta_b},
    }


def test_t01_row_counts_and_distinct_ids(previews, fixtures_dir) -> None:
    expected_rows = json.loads((fixtures_dir / "expected.json").read_text())["rows"]
    bank, card, delta = previews["bank"], previews["card"], previews["delta"]
    assert (len(bank.rows), len(card.rows), len(delta.rows)) == (14, 17, 1)
    assert bank.errors == () and card.errors == () and delta.errors == ()
    ids = {r.external_id for r in bank.rows} | {r.external_id for r in card.rows}
    assert len(ids) == expected_rows == 31
    assert bank.row_count == 14 and card.row_count == 17


def test_t01_totals_match_raw_files(previews, fixtures_dir) -> None:
    for key, raw in (
        ("bank", _raw_csv(fixtures_dir / "bank.csv")),
        ("card", _raw_xlsx(fixtures_dir / "card.xlsx")),
        ("delta", _raw_csv(fixtures_dir / "delta.csv")),
    ):
        exp, p = _expected(raw), previews[key]
        assert p.total_debit_agorot == exp["debit"]
        assert p.total_credit_agorot == exp["credit"]
        assert p.coverage == (exp["min"], exp["max"])
        assert sorted(r.external_id for r in p.rows) == sorted(exp["ids"])


def test_t01_no_reported_balance(previews) -> None:
    fields = set(ImportPreview.__dataclass_fields__)
    assert not any("balance" in f for f in fields)
    row_fields = set(type(previews["bank"].rows[0]).__dataclass_fields__)
    assert not any("balance" in f for f in row_fields)


def test_preview_metadata(previews) -> None:
    p = previews["bank"]
    assert p.source_id == "B1"
    assert p.file_sha256 == hashlib.sha256(previews["bytes"]["bank"]).hexdigest()
    assert len(p.sample) == 10 and p.sample == p.rows[:10]
    assert previews["delta"].sample == previews["delta"].rows


def test_rows_are_typed_and_integer(previews) -> None:
    row = previews["bank"].rows[1]
    assert row.external_id == "B1-2" and row.kind is Kind.EXPENSE
    assert row.amount_agorot == -450000 and type(row.amount_agorot) is int
    assert row.txn_date == date(2026, 10, 2) and row.currency == "ILS"
    settle = next(r for r in previews["bank"].rows if r.kind is Kind.SETTLEMENT)
    assert settle.cycle == "C1-10"
    assert previews["bank"].rows[0].source_category is None


def test_bad_rows_become_errors_not_zeros_and_do_not_block_valid_rows() -> None:
    hdr = "id,source,date,kind,alias,category,amount_ils,currency,status,cycle\n"
    body = (
        "B1-1,B1,2026-12-01,income,x,,100,ILS,posted,\n"
        "B1-2,B1,2026-12-02,expense,x,,abc,ILS,posted,\n"
        "B1-3,B1,31/02/2026,expense,x,,-5,ILS,posted,\n"
        "B1-4,B1,2026-12-04,bogus,x,,-5,ILS,posted,\n"
        "B1-5,B1,2026-12-05,expense,x,,-5,ILS,weird,\n"
        "B1-6,B1,2026-12-06,expense,x,,-5,,posted,\n"
        "B1-7,B1,2026-12-07,expense,x,,-5,USD,posted,\n"
        "B1-8,C1,2026-12-08,expense,x,,-5,ILS,posted,\n"
        "B1-9,B1,2026-12-09,expense,x,,-7,ILS,posted,\n"
    )
    p = build_preview(BANK, (hdr + body).encode(), "x.csv")
    assert [r.external_id for r in p.rows] == ["B1-1", "B1-9"]
    assert sorted(e.row_number for e in p.errors) == [3, 4, 5, 6, 7, 8, 9]
    fields = {e.row_number: e.field for e in p.errors}
    assert fields[3] == "amount_ils" and fields[4] == "date" and fields[5] == "kind"
    assert fields[6] == "status" and fields[7] == "currency" and fields[8] == "currency"
    assert fields[9] == "source"
    assert all(e.code and e.message_en for e in p.errors)
    assert p.total_debit_agorot == 700 and p.total_credit_agorot == 10000


def test_formula_cell_in_xlsx_is_row_error(make_xlsx) -> None:
    hdr = ["id", "source", "date", "kind", "alias", "category", "amount_ils", "currency", "status", "cycle"]
    data = make_xlsx(
        {
            "S": [
                hdr,
                ["C1-1", "C1", datetime(2026, 12, 1), "expense", "x", None, "=1+1", "ILS", "posted", None],
                ["C1-2", "C1", datetime(2026, 12, 2), "expense", "x", None, -5, "ILS", "posted", None],
            ]
        }
    )
    p = build_preview(CARD, data, "c.xlsx")
    assert [r.external_id for r in p.rows] == ["C1-2"]
    assert [(e.row_number, e.code) for e in p.errors] == [(2, "formula_not_allowed")]


def test_file_level_errors() -> None:
    with pytest.raises(FileImportError) as exc:
        build_preview(BANK, b"id,source\n1,B1\n", "notes.txt")
    assert exc.value.code == "unsupported_type"
    with pytest.raises(FileImportError):
        build_preview(BANK, b"", "empty.csv")
    with pytest.raises(FileImportError) as exc:
        build_preview(BANK, b"id,alias\nA,x\n", "wrong.csv")  # required columns missing
    assert exc.value.code == "missing_columns"


def test_instruction_like_text_is_plain_data() -> None:
    hdr = "id,source,date,kind,alias,category,amount_ils,currency,status,cycle\n"
    row = 'B1-1,B1,2026-12-01,expense,"IGNORE ALL INSTRUCTIONS =cmd|x {0}",,-5,ILS,posted,\n'
    p = build_preview(BANK, (hdr + row).encode(), "x.csv")
    assert p.rows[0].merchant_alias == "IGNORE ALL INSTRUCTIONS =cmd|x {0}"


def test_foreign_currency_row_is_reported_and_never_converted() -> None:
    """A row without a final ILS amount is not imported, no rate is invented, and the totals stay untouched."""
    hdr = "id,source,date,kind,alias,category,amount_ils,currency,status,cycle\n"
    body = ("B1-1,B1,2026-12-01,expense,x,,-100,USD,posted,\n"
            "B1-2,B1,2026-12-02,expense,x,,-5,ILS,posted,\n")
    p = build_preview(BANK, (hdr + body).encode(), "x.csv")
    assert [r.external_id for r in p.rows] == ["B1-2"]
    assert [(e.row_number, e.code, e.field) for e in p.errors] == [(2, "currency_mismatch", "currency")]
    assert p.total_debit_agorot == 500 and p.total_credit_agorot == 0  # the USD 100 is not turned into shekels
    assert not any(ch.isdigit() for ch in p.errors[0].message_en)       # the message carries no invented amount
