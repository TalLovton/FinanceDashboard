"""Import commit: file idempotency, strong identity, weak-fingerprint review, duplicate candidates."""
import hashlib
import uuid
from collections.abc import Callable
from dataclasses import dataclass, replace
from datetime import datetime

from services.domain.categorize import Category, normalize_merchant, resolve_category
from services.domain.models import ImportPreview, Kind, ParsedRow
from services.domain.ports import LedgerRepository, ReviewItem, StoredTransaction

DEFAULT_EXTERNAL_CARD_ALIASES = ("מקס איט פיננסי",)


@dataclass(frozen=True, slots=True)
class ExternalCardConfig:
    """Normalized-substring patterns for non-bank card rows in checking (D5)."""

    alias_patterns: tuple[str, ...] = DEFAULT_EXTERNAL_CARD_ALIASES

    def matches(self, merchant_norm: str) -> bool:
        return any(p and normalize_merchant(p) in merchant_norm for p in self.alias_patterns)


@dataclass(frozen=True, slots=True)
class ImportResult:
    new: int = 0
    updated: int = 0
    unchanged: int = 0
    rejected: int = 0
    pending_review: int = 0
    skipped_duplicate_file: bool = False


def source_ref_hash(source_id: str, external_id: str) -> str:
    return hashlib.sha256(f"{source_id}\x1f{external_id}".encode()).hexdigest()


def _fingerprint_hash(source_id: str, norm: str, row: ParsedRow) -> str:
    return source_ref_hash(source_id, f"fp\x1e{norm}\x1e{row.txn_date.isoformat()}\x1e{row.amount_agorot}")


def _classify(row: ParsedRow, norm: str, repo: LedgerRepository, cfg: ExternalCardConfig, manual: str | None):
    """Return (kind, category, origin)."""
    kind = row.kind
    if row.kind in (Kind.SETTLEMENT, Kind.EXPENSE) and cfg.matches(norm):
        kind = Kind.EXPENSE
        rule = Category.EXTERNAL_CARD.value
    else:
        rule = repo.get_rule(norm)
    cat, origin = resolve_category(manual=manual, source_category=row.source_category, rule=rule)
    return kind, cat.value, origin


def _flag_duplicates(repo: LedgerRepository, txn: StoredTransaction) -> None:
    if txn.kind != Kind.EXPENSE:
        return
    twins = [
        t for t in repo.find_weak_candidates(txn.source_id, txn.merchant_norm, txn.txn_date, txn.amount_agorot)
        if t.source_ref_hash != txn.source_ref_hash and t.kind == Kind.EXPENSE
    ]
    if twins:
        repo.set_duplicate_flag([txn.id, *[t.id for t in twins]])


def commit_import(
    preview: ImportPreview,
    repo: LedgerRepository,
    clock: Callable[[], datetime],
    *,
    external_cards: ExternalCardConfig = ExternalCardConfig(),
    new_id: Callable[[], str] = lambda: str(uuid.uuid4()),
) -> ImportResult:
    rejected = len(preview.errors)
    with repo.atomic():
        if repo.has_file(preview.source_id, preview.file_sha256):
            return ImportResult(skipped_duplicate_file=True)
        import_id = new_id()
        new = updated = unchanged = pending = 0
        for row in preview.rows:
            norm = normalize_merchant(row.merchant_alias)
            if row.external_id:
                ref = source_ref_hash(row.source_id, row.external_id)
            else:
                if repo.find_weak_candidates(row.source_id, norm, row.txn_date, row.amount_agorot):
                    repo.add_review_item(ReviewItem(new_id(), import_id, row.source_id, row.row_number,
                                                    "ambiguous_weak_match", norm, row.txn_date, row.amount_agorot))
                    pending += 1
                    continue
                ref = _fingerprint_hash(row.source_id, norm, row)
            existing = repo.get_by_ref(row.source_id, ref)
            if existing is not None:
                manual = existing.category if existing.category_origin == "manual" else None
                kind, cat, origin = _classify(row, norm, repo, external_cards, manual)
                changed = replace(
                    existing, txn_date=row.txn_date, kind=kind, merchant_alias=row.merchant_alias,
                    merchant_norm=norm, source_category=row.source_category, amount_agorot=row.amount_agorot,
                    currency=row.currency, status=row.status, cycle=row.cycle, category=cat, category_origin=origin,
                )
                if changed == existing:
                    unchanged += 1
                else:
                    repo.update(replace(changed, revision=existing.revision + 1, import_id=import_id))
                    updated += 1
                continue
            kind, cat, origin = _classify(row, norm, repo, external_cards, None)
            txn = StoredTransaction(
                id=new_id(), source_id=row.source_id, source_ref_hash=ref, txn_date=row.txn_date, kind=kind,
                merchant_alias=row.merchant_alias, merchant_norm=norm, source_category=row.source_category,
                category=cat, category_origin=origin, amount_agorot=row.amount_agorot, currency=row.currency,
                status=row.status, cycle=row.cycle, revision=1, import_id=import_id,
            )
            repo.insert(txn)
            _flag_duplicates(repo, txn)
            new += 1
        repo.record_import(preview.source_id, preview.file_sha256, clock(),
                           {"new": new, "updated": updated, "unchanged": unchanged,
                            "rejected": rejected, "pending_review": pending})
    return ImportResult(new, updated, unchanged, rejected, pending)
