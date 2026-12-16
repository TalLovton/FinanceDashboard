"""M1b D5 / docs/02 item 5a: non-bank card rows in checking are direct expenses."""
from datetime import date

from services.domain.categorize import normalize_merchant
from services.domain.ledger import ExternalCardConfig, commit_import
from services.domain.models import Kind
from services.domain.reconciliation import SettlementLink, reconcile

from conftest import B1, preview_of, row


def _max_rows():
    return [
        row("M1", source=B1, kind=Kind.SETTLEMENT, alias="מקס איט פיננסי", amount=-12000, day=date(2026, 12, 6)),
        row("M2", source=B1, kind=Kind.EXPENSE, alias="‏מקס  איט פיננסי!", amount=-3000, day=date(2026, 12, 7)),
    ]


def test_external_rows_are_direct_expense_by_posting_date(repo, clock):
    commit_import(preview_of(_max_rows(), B1), repo, clock)
    txns = {t.merchant_alias: t for t in repo.list_all()}
    assert len(repo.list_all()) == 2
    for t in repo.list_all():
        assert t.kind == Kind.EXPENSE and t.category == "external_card" and t.category_origin == "rule"
    assert sorted(t.txn_date for t in repo.list_all()) == [date(2026, 12, 6), date(2026, 12, 7)]
    assert txns


def test_external_rows_never_reconciled(repo, clock):
    commit_import(preview_of(_max_rows(), B1), repo, clock)
    assert reconcile(repo.list_all(), (SettlementLink("B1", "C1"),)) == ()


def test_pattern_is_configurable_and_ordinary_rows_unaffected(repo, clock):
    cfg = ExternalCardConfig(alias_patterns=(normalize_merchant("כרטיס אחר"),))
    commit_import(preview_of([row("A", source=B1, kind=Kind.SETTLEMENT, alias="כרטיס אחר"),
                              row("B", source=B1, kind=Kind.SETTLEMENT, alias="מקס איט פיננסי")], B1),
                  repo, clock, external_cards=cfg)
    by = {t.merchant_alias: t for t in repo.list_all()}
    assert by["כרטיס אחר"].category == "external_card" and by["כרטיס אחר"].kind == Kind.EXPENSE
    assert by["מקס איט פיננסי"].kind == Kind.SETTLEMENT
