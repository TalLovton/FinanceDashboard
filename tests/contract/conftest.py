"""Contract-test helpers. Tokens are generated per run; fixtures are synthetic."""
from __future__ import annotations

import json
import secrets
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from services.owner.app import create_app
from services.owner.auth import FakeVerifier
from services.owner.demo import demo_settings

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"
EXPECTED = json.loads((FIXTURES / "expected.json").read_text(encoding="utf-8"))
MONTH = EXPECTED["month"]


@pytest.fixture
def token() -> str:
    return secrets.token_urlsafe(24)


@pytest.fixture
def app(token, tmp_path):
    settings = demo_settings(verifier=FakeVerifier({token: "owner-sub-test"}), staging_dir=tmp_path / "staging",
                             seed=True)
    return create_app(settings)


@pytest.fixture
def client(app):
    with TestClient(app) as c:
        yield c


@pytest.fixture
def auth(token) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}
