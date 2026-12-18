"""MOCK_MODE: fixture wiring by default; real-data path reads sources from the table and fails closed (moto only)."""
from __future__ import annotations

import pytest

from services import runtime
from services.adapters.dynamo_table import DynamoTable
from services.config import (OWNER_SUBS_PLACEHOLDER, ConfigError, LambdaConfig, ingest_config, owner_config)
from tests.integration.conftest import TABLE

BASE = {"TABLE_NAME": TABLE, "BUCKET_NAME": "b", "OWNER_SUBS": "sub-1", "COGNITO_CLIENT_IDS": "c1"}


def put_source(ddb, sid="B1", kind="checking"):
    t = DynamoTable(ddb, TABLE)
    t.put(t.pk("SOURCES"), f"SRC#{sid}", {"kind": kind, "name": "bank", "currency": "ILS",
                                          "coverageStart": "2026-01-01", "coverageEnd": "2026-12-31"})


def test_mock_mode_is_the_default_and_uses_fixtures(ddb):
    assert owner_config(BASE).mock_mode is True and ingest_config(BASE).mock_mode is True
    deps = runtime.build_deps(LambdaConfig(TABLE, "b"), ddb)
    assert set(deps.sources) == {"B1", "C1"} and deps.demo is True


def test_real_mode_reads_sources_from_the_table_never_from_fixtures(ddb, monkeypatch, tmp_path):
    monkeypatch.setattr(runtime, "FIXTURES", tmp_path / "absent")  # a prod zip has no fixtures directory
    put_source(ddb)
    put_source(ddb, "C1", "card")
    deps = runtime.build_deps(LambdaConfig(TABLE, "b", mock_mode=False), ddb)
    assert set(deps.sources) == {"B1", "C1"} and deps.demo is False
    assert deps.coverage["B1"][0].isoformat() == "2026-01-01"


def test_real_mode_fails_closed(ddb, monkeypatch, tmp_path):
    cfg = LambdaConfig(TABLE, "b", mock_mode=False)
    with pytest.raises(ConfigError, match="fixtures are present"):  # fixtures shipped in the package
        runtime.build_deps(cfg, ddb)
    monkeypatch.setattr(runtime, "FIXTURES", tmp_path / "absent")
    with pytest.raises(ConfigError, match="no source"):  # nothing defined in the table
        runtime.build_deps(cfg, ddb)
    with pytest.raises(ConfigError, match="FIXTURES_DIR"):  # a fixture path configured
        ingest_config({**BASE, "MOCK_MODE": "false", "FIXTURES_DIR": "/x"})
    with pytest.raises(ConfigError, match="OWNER_SUBS"):  # the deploy-time placeholder allowlist
        owner_config({**BASE, "MOCK_MODE": "false", "OWNER_SUBS": OWNER_SUBS_PLACEHOLDER})
    assert owner_config({**BASE, "MOCK_MODE": "false"}).mock_mode is False
    with pytest.raises(ConfigError, match="MOCK_MODE"):
        ingest_config({**BASE, "MOCK_MODE": "maybe"})
