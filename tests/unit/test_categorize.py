"""M1b D4 categorization: precedence, manual override as rule, normalization."""
import pytest

from services.domain.categorize import Category, apply_manual_override, normalize_merchant, resolve_category
from services.domain.ledger import commit_import

from conftest import preview_of, row


@pytest.mark.parametrize("raw,expected", [
    ("  מכולת   ", "מכולת"),
    ("מכולת‏", "מכולת"),
    ("‫מכולת‬", "מכולת"),
    ("סופר-פארם!", "סופרפארם"),
    ("Shop  NAME", "shop name"),
    ("a\t b\n c", "a b c"),
    ("", ""),
])
def test_normalize_merchant(raw, expected):
    assert normalize_merchant(raw) == expected


def test_precedence_matrix():
    assert resolve_category(manual="dining", source_category="groceries", rule="shopping") == (Category.DINING, "manual")
    assert resolve_category(manual=None, source_category="groceries", rule="shopping") == (Category.GROCERIES, "source")
    assert resolve_category(manual=None, source_category=None, rule="shopping") == (Category.SHOPPING, "rule")
    assert resolve_category(manual=None, source_category=None, rule=None) == (Category.UNCLASSIFIED, "unclassified")
    # an unknown source category is ignored, not trusted
    assert resolve_category(manual=None, source_category="bogus", rule="shopping") == (Category.SHOPPING, "rule")


def test_codes_are_the_stable_set():
    assert {c.value for c in Category} == {"housing", "groceries", "dining", "transport", "subscriptions",
                                           "shopping", "external_card", "other", "unclassified"}


def test_manual_override_saved_as_rule_and_applied_to_new_txn(repo, clock):
    commit_import(preview_of([row("A", alias="Kiosk!", category=None)], sha="a"), repo, clock)
    (t,) = repo.list_all()
    assert t.category == "unclassified"
    apply_manual_override(repo, t.id, Category.DINING)
    assert repo.get_rule(normalize_merchant("kiosk")) == "dining"
    commit_import(preview_of([row("B", alias=" KIOSK ", category=None)], sha="b"), repo, clock)
    new = next(x for x in repo.list_all() if x.id != t.id)
    assert (new.category, new.category_origin) == ("dining", "rule")


def test_reimport_keeps_manual_category(repo, clock):
    commit_import(preview_of([row("A", alias="חנות", category="shopping", amount=-100)], sha="a"), repo, clock)
    apply_manual_override(repo, repo.list_all()[0].id, Category.OTHER)
    commit_import(preview_of([row("A", alias="חנות", category="shopping", amount=-150)], sha="b"), repo, clock)
    (t,) = repo.list_all()
    assert t.amount_agorot == -150 and t.revision == 2
    assert (t.category, t.category_origin) == ("other", "manual")


def test_source_category_beats_rule(repo, clock):
    repo.save_manual_rule(normalize_merchant("חנות"), "dining")
    commit_import(preview_of([row("A", alias="חנות", category="shopping")]), repo, clock)
    assert repo.list_all()[0].category == "shopping"
