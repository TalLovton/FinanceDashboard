"""Repository protocols and stored types. The domain depends on these, never on a database driver."""
from contextlib import AbstractContextManager
from dataclasses import dataclass
from datetime import date, datetime
from typing import Protocol

from services.domain.models import Kind, Status

HOUSEHOLD_ID = "h"  # single household in v1


@dataclass(frozen=True, slots=True)
class StoredTransaction:
    id: str  # random UUID, internal
    source_id: str
    source_ref_hash: str  # sha256(source_id, external_id); the raw external id is not stored
    txn_date: date
    kind: Kind
    merchant_alias: str
    merchant_norm: str
    source_category: str | None
    category: str
    category_origin: str  # manual | source | rule | unclassified
    amount_agorot: int
    currency: str
    status: Status
    cycle: str | None
    revision: int
    import_id: str | None
    duplicate_candidate: bool = False


@dataclass(frozen=True, slots=True)
class PlanVersion:
    """Planned net income P and fixed savings target S, effective from `effective_month` (YYYY-MM) onward."""

    effective_month: str
    planned_income_agorot: int
    savings_target_agorot: int
    allow_deficit: bool = False


@dataclass(frozen=True, slots=True)
class ReviewItem:
    id: str
    import_id: str | None
    source_id: str
    row_number: int
    reason: str
    merchant_norm: str
    txn_date: date
    amount_agorot: int


class TransactionRepository(Protocol):
    def atomic(self) -> AbstractContextManager[None]: ...
    def get_by_ref(self, source_id: str, ref_hash: str) -> StoredTransaction | None: ...
    def insert(self, txn: StoredTransaction) -> None: ...
    def update(self, txn: StoredTransaction) -> None: ...
    def list_all(self) -> list[StoredTransaction]: ...
    def list_by_source(self, source_id: str) -> list[StoredTransaction]: ...
    def find_weak_candidates(
        self, source_id: str, merchant_norm: str, txn_date: date, amount_agorot: int
    ) -> list[StoredTransaction]: ...
    def replace_duplicate_flags(self, ids: list[str]) -> None:
        """Flag exactly `ids` as duplicate candidates and clear the flag on every other row."""
        ...
    def set_category(self, txn_id: str, category: str, origin: str) -> None: ...
    def get_by_id(self, txn_id: str) -> StoredTransaction | None: ...


class ImportRepository(Protocol):
    def has_file(self, source_id: str, sha256: str) -> bool: ...
    def list_import_ids(self) -> list[str]: ...
    def record_import(self, source_id: str, sha256: str, imported_at: datetime, counts: dict[str, int]) -> str: ...
    def add_review_item(self, item: ReviewItem) -> None: ...
    def list_review_items(self) -> list[ReviewItem]: ...


class RuleRepository(Protocol):
    def get_rule(self, merchant_norm: str) -> str | None: ...
    def save_manual_rule(self, merchant_norm: str, category: str) -> None: ...


class PlanRepository(Protocol):
    """Plan versions by effective month; a version applies to its month and every later month."""

    def save_plan_version(self, version: PlanVersion) -> None: ...
    def plan_for_month(self, month: str) -> PlanVersion | None: ...


class LedgerRepository(TransactionRepository, ImportRepository, RuleRepository, Protocol):
    """Everything commit_import needs."""


class SnapshotRepository(LedgerRepository, PlanRepository, Protocol):
    """Everything build_snapshot reads."""
