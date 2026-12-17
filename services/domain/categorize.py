"""Deterministic categorization (D4). No AI. Hebrew labels live in the frontend, not here."""
import re
import unicodedata
from enum import StrEnum

from services.domain.ports import RuleRepository, TransactionRepository


class Category(StrEnum):
    HOUSING = "housing"
    GROCERIES = "groceries"
    DINING = "dining"
    TRANSPORT = "transport"
    SUBSCRIPTIONS = "subscriptions"
    SHOPPING = "shopping"
    EXTERNAL_CARD = "external_card"
    OTHER = "other"
    UNCLASSIFIED = "unclassified"


_BIDI = {0x200E, 0x200F, 0x202A, 0x202B, 0x202C, 0x202D, 0x202E, 0x2066, 0x2067, 0x2068, 0x2069, 0xFEFF}
_SPACES = re.compile(r"\s+")


def normalize_merchant(text: str) -> str:
    """Trim, strip bidi marks and punctuation, collapse spaces, case-fold."""
    s = unicodedata.normalize("NFKC", text)
    s = "".join(ch for ch in s if ord(ch) not in _BIDI and not unicodedata.category(ch).startswith("P"))
    return _SPACES.sub(" ", s).strip().casefold()


def resolve_category(*, manual: str | None, source_category: str | None, rule: str | None) -> tuple[Category, str]:
    """Order: manual override > source category (if a known code) > merchant rule > unclassified."""
    if manual:
        return Category(manual), "manual"
    if source_category in {c.value for c in Category}:
        return Category(source_category), "source"
    if rule:
        return Category(rule), "rule"
    return Category.UNCLASSIFIED, "unclassified"


def apply_manual_override(repo: TransactionRepository | RuleRepository, txn_id: str, category: Category) -> None:
    """Set the category by hand and remember it as a rule for the same normalized merchant."""
    txn = repo.get_by_id(txn_id)  # type: ignore[union-attr]
    if txn is None:
        raise KeyError("unknown transaction")
    repo.set_category(txn_id, Category(category).value, "manual")  # type: ignore[union-attr]
    repo.save_manual_rule(txn.merchant_norm, Category(category).value)  # type: ignore[union-attr]
