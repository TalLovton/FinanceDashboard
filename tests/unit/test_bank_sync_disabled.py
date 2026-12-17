"""Bank Sync is off by default: BANK_DISABLED before any config, secret, client or database access."""
from __future__ import annotations

from pathlib import Path

import pytest

from services import runtime
from services.bank_sync import handler as bank


@pytest.fixture(autouse=True)
def no_aws(monkeypatch):
    def boom(*a, **k):
        raise AssertionError("an AWS client was created")

    monkeypatch.setattr(runtime, "boto_client", boom)


@pytest.mark.parametrize("env", [{}, {"BANK_SYNC_ENABLED": "false"}, {"BANK_SYNC_ENABLED": "0"}])
def test_disabled_by_default_touches_nothing(env):
    assert bank.handler({}, None, env=env) == {"statusCode": 409, "error": {"code": "BANK_DISABLED"}}


def test_disabled_needs_no_table_bucket_or_secret_name():
    assert bank.handler({}, None, env={"BANK_SYNC_ENABLED": "false"})["error"]["code"] == "BANK_DISABLED"


def test_a_malformed_flag_is_a_configuration_error_not_enabled():
    from services.config import ConfigError

    with pytest.raises(ConfigError, match="BANK_SYNC_ENABLED"):
        bank.handler({}, None, env={"BANK_SYNC_ENABLED": "maybe"})


def test_enabled_without_its_settings_fails_naming_the_variable():
    from services.config import ConfigError

    with pytest.raises(ConfigError, match="TABLE_NAME"):
        bank.handler({}, None, env={"BANK_SYNC_ENABLED": "true"})


def test_enabled_uses_only_the_fake_bank_through_the_normal_pipeline(monkeypatch):
    from datetime import UTC, datetime

    from services.adapters.sqlite_repo import SqliteRepository
    from services.ingest.pipeline import Deps
    from tests.integration.conftest import AS_OF, COVERAGE, SOURCES

    deps = Deps(SqliteRepository.memory(), SOURCES, COVERAGE, lambda: AS_OF, lambda: datetime(2026, 12, 15, tzinfo=UTC))
    env = {"BANK_SYNC_ENABLED": "true", "TABLE_NAME": "t", "BUCKET_NAME": "b", "BANK_SECRET_NAME": "n"}
    r = bank.handler({}, None, env=env, deps=deps)
    assert r == {"statusCode": 200, "counts": {"files": 1, "failed": 0}} and deps.repo.list_all()


def test_ingest_and_bank_sync_import_without_the_web_framework():
    import subprocess
    import sys

    code = ("import sys, services.ingest.handler, services.bank_sync.handler;"
            "bad = [m for m in ('fastapi', 'mangum', 'starlette') if m in sys.modules]; assert not bad, bad")
    r = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True,
                       cwd=Path(__file__).resolve().parents[2])
    assert r.returncode == 0, r.stderr
