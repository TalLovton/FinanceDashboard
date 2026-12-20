"""M1b identity and idempotency: T01, T02, T09 (ingest part), pending->posted, weak fingerprint."""
import json
from dataclasses import replace
from datetime import date

from services.domain.ledger import commit_import
from services.domain.models import Status

from conftest import FIXTURES, C1, fixture_preview, preview_of, row

EXPECTED = json.loads((FIXTURES / "expected.json").read_text(encoding="utf-8"))


def _import_base(repo, clock, reverse=False):
    results = [commit_import(fixture_preview(f, reverse=reverse), repo, clock) for f in ("bank.csv", "card.xlsx")]
    return results


def test_t01_all_rows_persisted(repo, clock):
    """T01: 14 bank + 17 card rows -> 31 persisted."""
    results = _import_base(repo, clock)
    assert [r.new for r in results] == [14, 17]
    assert len(repo.list_all()) == EXPECTED["rows"]


def test_t02_reimport_same_files_is_noop(repo, clock):
    """T02: same file hash for same source -> no-op."""
    _import_base(repo, clock)
    again = _import_base(repo, clock)
    assert all(r.skipped_duplicate_file and r.new == 0 for r in again)
    assert len(repo.list_all()) == EXPECTED["rows"]


def test_t02_reversed_rows_and_order_never_duplicate(repo, clock):
    """T02: reversed file order / row order keeps 31 rows and both restaurant charges."""
    commit_import(fixture_preview("card.xlsx"), repo, clock)
    commit_import(fixture_preview("bank.csv"), repo, clock)
    again = _import_base(repo, clock, reverse=True)
    assert all(not r.skipped_duplicate_file and r.new == 0 and r.updated == 0 for r in again)
    assert sum(r.unchanged for r in again) == EXPECTED["rows"]
    rows = repo.list_all()
    assert len(rows) == EXPECTED["rows"]
    dining = [t for t in rows if t.merchant_alias == "מסעדת הדגמה" and t.txn_date == date(2026, 12, 8)]
    assert len(dining) == 2 and all(t.duplicate_candidate for t in dining)
    assert sum(1 for t in rows if t.duplicate_candidate) == 2 * EXPECTED["duplicatePairs"]


def test_t09_delta_adds_one_and_repeat_adds_zero(repo, clock):
    """T09 (ingest): delta.csv adds exactly one row; repeating adds none."""
    _import_base(repo, clock)
    first = commit_import(fixture_preview("delta.csv"), repo, clock)
    assert first.new == 1 and len(repo.list_all()) == EXPECTED["afterDelta"]["rows"]
    second = commit_import(fixture_preview("delta.csv"), repo, clock)
    assert second.new == 0 and len(repo.list_all()) == EXPECTED["afterDelta"]["rows"]


def test_pending_to_posted_updates_and_bumps_revision(repo, clock):
    """Same identity, pending -> posted: one row, revision 2."""
    commit_import(preview_of([row("P1", status=Status.PENDING)], sha="a"), repo, clock)
    res = commit_import(preview_of([row("P1", status=Status.POSTED)], sha="b"), repo, clock)
    (txn,) = repo.list_all()
    assert (res.new, res.updated) == (0, 1)
    assert txn.status == Status.POSTED and txn.revision == 2


def test_changed_amount_updates_unchanged_does_not(repo, clock):
    commit_import(preview_of([row("A1", amount=-500)], sha="a"), repo, clock)
    res = commit_import(preview_of([row("A1", amount=-700)], sha="b"), repo, clock)
    assert res.updated == 1 and repo.list_all()[0].amount_agorot == -700
    res = commit_import(preview_of([row("A1", amount=-700)], sha="c"), repo, clock)
    assert res.unchanged == 1 and repo.list_all()[0].revision == 2


def test_identical_charges_with_different_ids_both_kept_and_flagged(repo, clock):
    res = commit_import(preview_of([row("X1"), row("X2")]), repo, clock)
    assert res.new == 2
    assert all(t.duplicate_candidate for t in repo.list_all())


def test_same_external_id_different_source_is_distinct(repo, clock):
    from conftest import B1

    commit_import(preview_of([row("S1")], C1, "a"), repo, clock)
    commit_import(preview_of([row("S1", source=B1)], B1, "b"), repo, clock)
    assert len(repo.list_all()) == 2


def test_weak_fingerprint_ambiguity_goes_to_pending_review(repo, clock):
    """No external id + a matching existing row -> pending_review, never merged or inserted."""
    commit_import(preview_of([row("W1", alias="קיוסק", amount=-40)], sha="a"), repo, clock)
    res = commit_import(preview_of([replace(row("", alias="קיוסק", amount=-40))], sha="b"), repo, clock)
    assert res.pending_review == 1 and res.new == 0
    assert len(repo.list_all()) == 1 and len(repo.list_review_items()) == 1


def test_missing_id_without_candidate_is_inserted(repo, clock):
    res = commit_import(preview_of([row("", alias="ייחודי", amount=-41)], sha="a"), repo, clock)
    assert res.new == 1 and res.pending_review == 0


def test_rejected_count_from_preview_errors(repo, clock):
    from services.domain.models import RowError

    p = preview_of([row("R1")])
    p = replace(p, errors=(RowError(3, "amount_ils", "invalid_amount", "bad"),))
    assert commit_import(p, repo, clock).rejected == 1


def test_internal_ids_are_uuid_and_raw_external_id_not_stored(repo, clock):
    import uuid

    commit_import(preview_of([row("SECRET-EXT-ID")]), repo, clock)
    t = repo.list_all()[0]
    uuid.UUID(t.id)
    assert "SECRET-EXT-ID" not in repr(t) and len(t.source_ref_hash) == 64


def test_overlapping_week_import_adds_only_new_rows_and_updates_changed_ones(repo, clock):
    first = [row(f"W{i}", day=date(2026, 12, i), amount=-100 * i) for i in range(1, 8)]          # days 1..7
    commit_import(preview_of(first, sha="week1"), repo, clock)
    overlap = [replace(r, amount_agorot=-9999) if r.external_id == "W6" else r for r in first[4:]]  # days 5..7, W6 changed
    overlap += [row(f"W{i}", day=date(2026, 12, i), amount=-100 * i) for i in range(8, 11)]         # days 8..10 are new
    res = commit_import(preview_of(overlap, sha="week2"), repo, clock)
    assert (res.new, res.updated, res.unchanged) == (3, 1, 2)
    rows = repo.list_all()
    assert len(rows) == 10 and len({t.id for t in rows}) == 10
    assert {t.amount_agorot for t in rows if t.txn_date == date(2026, 12, 6)} == {-9999}
