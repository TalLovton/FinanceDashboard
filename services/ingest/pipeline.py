"""The import pipeline shared by the Owner API commit and the Ingest handler (D6): preview -> commit -> projection.

Deterministic where it matters: the operation id of an import is the file's sha256, and ids minted while committing
derive from it, so repeating a crashed or re-delivered import converges to the same items instead of duplicating them.
No framework and no AWS import here beyond the adapters' own types.
"""
from __future__ import annotations

import uuid
from collections.abc import Callable, Mapping
from contextlib import AbstractContextManager, nullcontext
from dataclasses import dataclass
from datetime import date, datetime

from services.adapters.dynamo_repo import DynamoRepository
from services.adapters.projection_store import ALL, PointerConflict, ProjectionStore
from services.domain.errors import FileImportError
from services.domain.ledger import ImportResult, commit_import
from services.domain.models import ImportPreview, Source
from services.domain.periods import month_key, prev_month
from services.domain.ports import SnapshotRepository
from services.domain.snapshot import SnapshotFilters, build_snapshot
from services.imports.preview import build_preview

_NS = uuid.UUID("0b6d6a52-2d0e-4c55-a0a3-6a1d4a5f7e21")


def deterministic_ids(seed: str) -> Callable[[], str]:
    """A repeatable id sequence for one operation (same seed, same sequence)."""
    n = 0

    def next_id() -> str:
        nonlocal n
        n += 1
        return str(uuid.uuid5(_NS, f"{seed}:{n}"))

    return next_id


@dataclass(frozen=True, slots=True)
class Deps:
    repo: SnapshotRepository
    sources: Mapping[str, Source]
    coverage: Mapping[str, tuple[date, date]]
    as_of: Callable[[], date]
    clock: Callable[[], datetime]
    projection: ProjectionStore | None = None
    demo: bool = False


@dataclass(frozen=True, slots=True)
class Outcome:
    status: str  # complete | needs_review | failed | duplicate_file
    counts: dict[str, int] | None = None
    data_version: str | None = None
    error_code: str | None = None


def _scope(repo: SnapshotRepository, op_id: str) -> AbstractContextManager[None]:
    # DynamoDB groups the writes of one operation under its id; SQLite needs no such thing.
    return repo.atomic(op_id=op_id) if isinstance(repo, DynamoRepository) else nullcontext()  # type: ignore[call-arg]


def commit_preview(deps: Deps, preview: ImportPreview) -> ImportResult:
    """Commit an already validated preview (all-or-retry-safe on DynamoDB)."""
    ids = deterministic_ids(preview.file_sha256) if isinstance(deps.repo, DynamoRepository) else None
    kwargs = {"new_id": ids} if ids else {}
    with _scope(deps.repo, preview.file_sha256):
        return commit_import(preview, deps.repo, deps.clock, **kwargs)


def months_to_rebuild(deps: Deps) -> list[str]:
    """Every ledger month. Pages embed the data version and prior-period data, so a version is never built from a mix
    of old and new months; at v1 scale (a few months) rebuilding all of them is cheap."""
    start = month_key(min(c[0] for c in deps.coverage.values()))
    months, m = [], month_key(deps.as_of())
    while m >= start:
        months.append(m)
        m = prev_month(m)
    return sorted(months)


def build_pages(deps: Deps) -> dict[tuple[str, str], dict]:
    pages: dict[tuple[str, str], dict] = {}
    for month in months_to_rebuild(deps):
        for flt in (None, *sorted(deps.sources)):
            snap = build_snapshot(deps.repo, deps.as_of(), month, SnapshotFilters(flt), sources=deps.sources,
                                  coverage=deps.coverage, demo=deps.demo)
            pages[(month, flt or ALL)] = snap
    return pages


def publish_projection(deps: Deps) -> str | None:
    """Build every page from one ledger state and swap CURRENT. One retry if another publisher won the swap."""
    if deps.projection is None:
        return None
    for attempt in (1, 2):
        expected = deps.projection.current_version()
        pages = build_pages(deps)
        version = next(iter(pages.values()))["dataVersion"]
        try:
            deps.projection.publish(version, pages, expected_current=expected)
            return version
        except PointerConflict:
            if attempt == 2:
                raise
    return None  # unreachable


def run_import(deps: Deps, source_id: str, data: bytes, filename: str, *, allow_partial: bool) -> Outcome:
    """File bytes -> new version. A bad file leaves the ledger and CURRENT untouched."""
    source = deps.sources.get(source_id)
    if source is None:
        return Outcome("failed", error_code="UNKNOWN_SOURCE")
    try:
        preview = build_preview(source, data, filename)
    except FileImportError as exc:
        return Outcome("failed", error_code=exc.code.upper())
    if preview.errors and not allow_partial:
        return Outcome("failed", error_code="PARTIAL_NOT_ALLOWED")
    result = commit_preview(deps, preview)
    counts = {"new": result.new, "updated": result.updated, "unchanged": result.unchanged,
              "rejected": result.rejected, "pendingReview": result.pending_review}
    if result.skipped_duplicate_file:
        return Outcome("duplicate_file", counts, deps.projection.current_version() if deps.projection else None)
    version = publish_projection(deps)
    return Outcome("needs_review" if result.pending_review else "complete", counts, version)
