"""Versioned projection (pages -> conditional pointer swap), mixed-version refusal, and retry of a half-written import."""
from __future__ import annotations

import json

import pytest

from services.adapters.dynamo_repo import DynamoRepository
from services.adapters.dynamo_table import DynamoTable
from services.adapters.projection_store import ALL, MixedVersionError, PointerConflict, ProjectionStore
from services.domain.ledger import commit_import
from services.ingest.pipeline import Deps, build_pages, commit_preview, deterministic_ids, publish_projection
from tests.integration.conftest import AS_OF, COVERAGE, MONTH, SOURCES, TABLE, fixture_preview, manifest_plan


def page(version: str, month: str = MONTH, **extra) -> dict:
    return {"dataVersion": version, "month": month, "kpis": {"expense": 100}, **extra}


@pytest.fixture
def store(ddb):
    return ProjectionStore(ddb, TABLE)


@pytest.fixture
def deps(ddb, dynamo_repo, clock):
    return Deps(dynamo_repo, SOURCES, COVERAGE, lambda: AS_OF, clock, ProjectionStore(ddb, TABLE), demo=True)


# ---- pointer swap ------------------------------------------------------------------------------------------
def test_publish_then_read_serves_the_current_version_only(store):
    assert store.current_version() is None and store.read(MONTH) is None
    assert store.publish("v1", {(MONTH, ALL): page("v1")}, expected_current=None)
    assert store.read(MONTH)["dataVersion"] == "v1"
    assert store.publish("v2", {(MONTH, ALL): page("v2", kpis={"expense": 200})}, expected_current="v1")
    assert store.current_version() == "v2" and store.read(MONTH)["kpis"]["expense"] == 200
    assert store.read("2026-11") is None  # a page the version does not have


def test_swap_with_a_stale_expectation_fails_and_leaves_current_alone(store):
    store.publish("v1", {(MONTH, ALL): page("v1")}, expected_current=None)
    store.publish("v2", {(MONTH, ALL): page("v2")}, expected_current="v1")
    with pytest.raises(PointerConflict):
        store.publish("v3", {(MONTH, ALL): page("v3")}, expected_current="v1")
    assert store.current_version() == "v2" and store.read(MONTH)["dataVersion"] == "v2"
    with pytest.raises(PointerConflict):
        store.publish("v4", {(MONTH, ALL): page("v4")}, expected_current=None)  # first-publish race


def test_publishing_the_current_version_again_is_a_noop(store):
    store.publish("v1", {(MONTH, ALL): page("v1")}, expected_current=None)
    assert store.publish("v1", {(MONTH, ALL): page("v1")}, expected_current="v1") is False


def test_crash_after_pages_before_the_swap_keeps_serving_the_old_version_and_retry_finishes(store, monkeypatch):
    store.publish("v1", {(MONTH, ALL): page("v1")}, expected_current=None)
    real = store._swap

    def crash(*a, **k):
        raise RuntimeError("lambda died")

    monkeypatch.setattr(store, "_swap", crash)
    with pytest.raises(RuntimeError):
        store.publish("v2", {(MONTH, ALL): page("v2")}, expected_current="v1")
    assert store.current_version() == "v1" and store.read(MONTH)["dataVersion"] == "v1"  # unreferenced pages are harmless
    monkeypatch.setattr(store, "_swap", real)
    assert store.publish("v2", {(MONTH, ALL): page("v2")}, expected_current="v1")
    assert store.read(MONTH)["dataVersion"] == "v2"


# ---- mixed versions ----------------------------------------------------------------------------------------
def test_publish_refuses_pages_from_another_version(store):
    with pytest.raises(MixedVersionError):
        store.publish("v2", {(MONTH, ALL): page("v2"), ("2026-11", ALL): page("v1", "2026-11")}, expected_current=None)
    assert store.current_version() is None


def test_reader_refuses_a_page_that_does_not_match_its_manifest(store, ddb):
    store.publish("v1", {(MONTH, ALL): page("v1")}, expected_current=None)
    t = DynamoTable(ddb, TABLE)
    pk = t.pk("V", "v1", "M", MONTH)
    t.put(pk, f"SUMMARY#{ALL}", {"dataVersion": "v0", "body": json.dumps(page("v0"))})  # tampered / stale page
    with pytest.raises(MixedVersionError):
        store.read(MONTH)
    t.put(pk, f"SUMMARY#{ALL}", {"dataVersion": "v1", "body": json.dumps(page("v0"))})  # body disagrees
    with pytest.raises(MixedVersionError):
        store.read(MONTH)


# ---- pipeline: all pages come from one ledger state --------------------------------------------------------
def test_every_published_page_shares_the_ledger_data_version(deps, clock):
    deps.repo.save_plan_version(manifest_plan())
    for n in ("bank.csv", "card.xlsx"):
        commit_preview(deps, fixture_preview(n))
    pages = build_pages(deps)
    assert {p["dataVersion"] for p in pages.values()} == {deps.repo.list_import_ids() and next(iter(pages.values()))["dataVersion"]}
    version = publish_projection(deps)
    page_ = deps.projection.read(MONTH)
    assert page_["dataVersion"] == version and page_["month"] == MONTH
    assert deps.projection.read(MONTH, "C1")["filters"]["sourceId"] == "C1"
    commit_preview(deps, fixture_preview("delta.csv"))
    new_version = publish_projection(deps)
    assert new_version != version and deps.projection.read("2026-11")["dataVersion"] == new_version


# ---- half-written import -----------------------------------------------------------------------------------
def _ledger(repo) -> list[tuple]:
    return [(t.source_id, t.source_ref_hash, t.txn_date, t.amount_agorot, t.category, t.import_id)
            for t in repo.list_all()]


@pytest.mark.parametrize("crash_after_chunks", [0, 1, 2])
def test_a_crashed_import_can_be_repeated_and_converges(ddb, clock, monkeypatch, crash_after_chunks):
    clean = DynamoRepository(ddb, "clean")
    from services.adapters.dynamo_table import create_table

    create_table(ddb, "clean")
    d_clean = Deps(clean, SOURCES, COVERAGE, lambda: AS_OF, clock)
    commit_preview(d_clean, fixture_preview("bank.csv"))

    repo = DynamoRepository(ddb, TABLE)
    d = Deps(repo, SOURCES, COVERAGE, lambda: AS_OF, clock)
    real, calls = DynamoTable._transact, {"n": 0}

    def flaky(self, items):
        calls["n"] += 1
        if calls["n"] > crash_after_chunks:
            raise RuntimeError("lambda died mid-import")
        return real(self, items)

    monkeypatch.setattr(DynamoTable, "_transact", flaky)
    with pytest.raises(RuntimeError):
        commit_preview(d, fixture_preview("bank.csv"))
    monkeypatch.setattr(DynamoTable, "_transact", real)

    assert not repo.has_file("B1", fixture_preview("bank.csv").file_sha256)  # the marker is written last
    commit_preview(d, fixture_preview("bank.csv"))  # same file, same operation id
    assert _ledger(repo) == _ledger(clean)
    assert len(repo.list_all()) == len({t.id for t in repo.list_all()})
    assert repo.list_import_ids() == clean.list_import_ids()


def test_deterministic_ids_repeat_per_seed():
    a, b, c = deterministic_ids("x"), deterministic_ids("x"), deterministic_ids("y")
    assert [a(), a(), a()] == [b(), b(), b()] and a() != c()


def test_commit_import_without_an_operation_still_works_on_dynamo(dynamo_repo, clock):
    commit_import(fixture_preview("bank.csv"), dynamo_repo, clock)  # random ids, a fresh operation id
    assert len(dynamo_repo.list_all()) > 0
