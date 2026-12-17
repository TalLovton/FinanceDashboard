"""Integration fixtures: moto (in-memory AWS) only. No real AWS call is possible: dummy credentials, and any
non-loopback socket connect fails the test."""
from __future__ import annotations

import json
import socket
from datetime import UTC, date, datetime
from pathlib import Path

import boto3
import pytest
from moto import mock_aws

from services.adapters.dynamo_repo import DynamoRepository
from services.adapters.dynamo_table import create_table
from services.adapters.sqlite_repo import SqliteRepository
from services.domain.models import Source, SourceKind
from services.domain.ports import PlanVersion
from services.imports.preview import build_preview

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"
MANIFEST = json.loads((FIXTURES / "manifest.json").read_text(encoding="utf-8"))
EXPECTED = json.loads((FIXTURES / "expected.json").read_text(encoding="utf-8"))
AS_OF = date.fromisoformat(MANIFEST["asOf"])
COV = tuple(date.fromisoformat(d) for d in MANIFEST["coverage"])
B1 = Source("B1", SourceKind.CHECKING, "bank", "ILS")
C1 = Source("C1", SourceKind.CARD, "card", "ILS")
SOURCES = {"B1": B1, "C1": C1}
COVERAGE = {"B1": COV, "C1": COV}
MONTH = EXPECTED["month"]
REGION = "eu-central-1"
TABLE = "ledger-test"


@pytest.fixture(autouse=True)
def _offline(monkeypatch):
    """Dummy credentials for moto, and a hard stop on any real network connection (proves no AWS call is made)."""
    for k, v in {"AWS_ACCESS_KEY_ID": "testing", "AWS_SECRET_ACCESS_KEY": "testing", "AWS_SESSION_TOKEN": "testing",
                 "AWS_DEFAULT_REGION": REGION, "AWS_EC2_METADATA_DISABLED": "true"}.items():
        monkeypatch.setenv(k, v)
    real = socket.socket.connect

    def guarded(self, address, *a, **kw):
        host = address[0] if isinstance(address, tuple) else address
        if self.family != socket.AF_UNIX and host not in ("127.0.0.1", "::1", "localhost"):
            raise AssertionError(f"network access attempted: {host}")
        return real(self, address, *a, **kw)

    monkeypatch.setattr(socket.socket, "connect", guarded)


@pytest.fixture
def aws():
    with mock_aws():
        yield


@pytest.fixture
def ddb(aws):
    client = boto3.client("dynamodb", region_name=REGION)
    create_table(client, TABLE)
    return client


@pytest.fixture
def dynamo_repo(ddb):
    return DynamoRepository(ddb, TABLE)


@pytest.fixture(params=["sqlite", "dynamo"])
def repo(request):
    if request.param == "sqlite":
        r = SqliteRepository.memory()
        yield r
        r.close()
    else:
        yield request.getfixturevalue("dynamo_repo")


@pytest.fixture
def clock():
    return lambda: datetime(2026, 12, 15, 12, 0, tzinfo=UTC)


def fixture_preview(name: str):
    src = B1 if name.startswith("bank") else C1
    return build_preview(src, (FIXTURES / name).read_bytes(), name)


def manifest_plan() -> PlanVersion:
    return PlanVersion("2026-09", MANIFEST["plannedIncomeAgorot"], MANIFEST["savingsTargetAgorot"], False)
