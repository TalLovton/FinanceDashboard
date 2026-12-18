"""M5 export: CSV rows for Excel, formula-injection guard, stable export ids, and the restore round trip."""
import csv
import io
from datetime import date

import pytest

from services.domain.export import (EXPORT_HEADER, export_csv, export_id, format_amount, guard_cell, select_rows)
from services.domain.periods import month_window
from services.domain import analytics as an
from services.imports.preview import build_preview

from conftest import AS_OF, C1, MONTH, SOURCES, preview_of, row


@pytest.mark.parametrize("raw", ["=1+1", "+1", "-1", "@SUM(A1)", "\tx", "\rx", "  =1+1", "\t=cmd", "=HYPERLINK(\"http://x\")"])
def test_guard_prefixes_every_formula_start(raw):
    out = guard_cell(raw)
    assert out == "'" + raw
    assert out[0] == "'"


@pytest.mark.parametrize("raw", ["", "שכירות", "Shop 1=2", "a-b", "12", " plain", "'=already", "x@y"])
def test_guard_leaves_ordinary_text_alone(raw):
    assert guard_cell(raw) == raw


@pytest.mark.parametrize("agorot,text", [(0, "0.00"), (5, "0.05"), (-5, "-0.05"), (100, "1.00"), (-450000, "-4500.00"),
                                         (1234567, "12345.67"), (9007199254740991, "90071992547409.91")])
def test_amount_is_exact_decimal_shekels(agorot, text):
    assert format_amount(agorot) == text


def test_export_id_is_stable_opaque_and_not_the_internal_id(loaded):
    t = loaded.list_all()
    ids = [export_id(x) for x in t]
    assert ids == [export_id(x) for x in t]                    # same store, same ids
    assert len(set(ids)) == len(t)                              # distinct
    assert not set(ids) & {x.id for x in t}                    # the internal uuid never leaves
    assert not any(x.source_ref_hash in e for x in t for e in ids)  # nor the stored hash
    assert all(e.startswith("X") and len(e) == 21 for e in ids)


def test_select_rows_filters_and_orders_deterministically(loaded):
    t = loaded.list_all()
    rows = select_rows(t, date_from=date(2026, 12, 1), date_to=date(2026, 12, 31), source_id=None)
    assert rows and all(date(2026, 12, 1) <= r.txn_date <= date(2026, 12, 31) for r in rows)
    assert [(r.txn_date, export_id(r)) for r in rows] == sorted((r.txn_date, export_id(r)) for r in rows)
    only_c1 = select_rows(t, date_from=None, date_to=None, source_id="C1")
    assert only_c1 and {r.source_id for r in only_c1} == {"C1"}
    assert select_rows(t, date_from=date(2030, 1, 1), date_to=None, source_id=None) == []


def _parse(data: bytes) -> list[dict[str, str]]:
    assert data.startswith(b"\xef\xbb\xbf")                    # UTF-8 BOM so Excel reads Hebrew
    return list(csv.DictReader(io.StringIO(data.decode("utf-8-sig"), newline="")))


def test_csv_has_bom_header_hebrew_and_crlf(repo, clock):
    from services.domain.ledger import commit_import

    commit_import(preview_of([row("a", alias="שכירות, \"דירה\"", amount=-450000, category="housing")]), repo, clock)
    data = export_csv(repo.list_all(), date_from=None, date_to=None, source_id=None)
    assert data.startswith(b"\xef\xbb\xbf" + ",".join(EXPORT_HEADER).encode() + b"\r\n")
    rows = _parse(data)
    assert rows[0]["alias"] == 'שכירות, "דירה"' and rows[0]["amount_ils"] == "-4500.00"
    assert rows[0]["currency"] == "ILS" and rows[0]["kind"] == "expense" and rows[0]["status"] == "posted"


def test_hostile_cells_are_guarded_but_amounts_stay_numbers(repo, clock):
    from services.domain.ledger import commit_import

    hostile = '=HYPERLINK("http://example.invalid","x")'
    commit_import(preview_of([row("a", alias=hostile, amount=-1000), row("b", alias="+cmd|' /C calc'!A0", amount=-2000),
                              row("c", alias="@x", amount=-3000), row("d", alias="\t=1", amount=-4000)]), repo, clock)
    rows = _parse(export_csv(repo.list_all(), date_from=None, date_to=None, source_id=None))
    assert sorted(r["amount_ils"] for r in rows) == ["-10.00", "-20.00", "-30.00", "-40.00"]  # not text-guarded
    for r in rows:
        assert not r["alias"].lstrip()[0] in "=+-@\t\r"
        assert r["alias"].startswith("'")


def test_unclassified_is_exported_as_empty_category(repo, clock):
    from services.domain.ledger import commit_import

    commit_import(preview_of([row("a", amount=-1000)]), repo, clock)
    assert _parse(export_csv(repo.list_all(), date_from=None, date_to=None, source_id=None))[0]["category"] == ""


def _restore(data: bytes, source, repo, clock):
    from services.domain.ledger import commit_import

    p = build_preview(source, data, "export.csv")
    assert p.errors == (), p.errors
    return commit_import(p, repo, clock)


def test_restore_round_trip_gives_same_totals_and_no_duplicates(loaded, clock):
    from services.adapters.sqlite_repo import SqliteRepository

    fresh = SqliteRepository.memory()
    try:
        for sid, src in SOURCES.items():
            res = _restore(export_csv(loaded.list_all(), date_from=None, date_to=None, source_id=sid), src, fresh, clock)
            assert res.rejected == 0
        a, b = loaded.list_all(), fresh.list_all()
        assert len(a) == len(b) == 31
        w = month_window(MONTH, AS_OF)
        for fn in (lambda t: an.expense_total(t, w), lambda t: an.net_cashflow(t, w, {"B1"}),
                   lambda t: an.actual_income(t, w), lambda t: an.category_breakdown(t, w)):
            assert fn(a) == fn(b)
        # the same export imported again changes nothing
        again = _restore(export_csv(loaded.list_all(), date_from=None, date_to=None, source_id="C1"), C1, fresh, clock)
        assert (again.new, again.updated) == (0, 0)
        assert len(fresh.list_all()) == 31
    finally:
        fresh.close()


def test_restore_keeps_two_identical_charges_and_all_kinds(loaded, clock):
    from services.adapters.sqlite_repo import SqliteRepository

    fresh = SqliteRepository.memory()
    try:
        _restore(export_csv(loaded.list_all(), date_from=None, date_to=None, source_id="C1"), C1, fresh, clock)
        dining = [t for t in fresh.list_all() if t.txn_date == date(2026, 12, 8) and t.amount_agorot == -20000]
        assert len(dining) == 2                                  # the suspicious pair is still two real rows
        kinds = lambda repo: {(t.kind, t.txn_date, t.amount_agorot) for t in repo.list_by_source("C1")}  # noqa: E731
        assert kinds(fresh) == kinds(loaded)                     # refunds and every kind survive
    finally:
        fresh.close()
