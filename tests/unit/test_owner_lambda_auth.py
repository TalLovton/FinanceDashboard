"""Owner Lambda auth: claims come from the API Gateway JWT authorizer; the app re-checks them and the owner allowlist."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from services.owner.app import create_app
from services.owner.auth import DENY_ALL, ClaimsPolicy
from services.owner.demo import demo_settings
from services.owner.errors import ApiError

NOW = 1_800_000_000.0
OWNER = "owner-sub-1"
CLIENT = "client-abc"


def policy(**kw) -> ClaimsPolicy:
    args = dict(allowed_subs=frozenset({OWNER}), client_ids=frozenset({CLIENT}), issuer=None, clock=lambda: NOW)
    args.update(kw)
    return ClaimsPolicy(**args)


def claims(**over) -> dict:
    base = {"sub": OWNER, "token_use": "access", "client_id": CLIENT, "exp": str(int(NOW) + 600),
            "iss": "https://issuer.example/pool"}
    base.update(over)
    return {k: v for k, v in base.items() if v is not None}


def status_of(c, p=None) -> int:
    try:
        policy_ = p or policy()
        policy_.owner_from(c)
        return 200
    except ApiError as e:
        return e.status


def test_valid_owner_claims_are_accepted_and_household_is_derived():
    owner = policy().owner_from(claims())
    assert owner.sub == OWNER and owner.household_id == "h"


@pytest.mark.parametrize("bad", [
    None, {}, claims(token_use="id"), claims(token_use=None), claims(client_id="other"), claims(client_id=None),
    claims(exp=str(int(NOW) - 1)), claims(exp=str(int(NOW))), claims(exp=None), claims(exp="not-a-number"),
    claims(sub=None), claims(sub=""),
])
def test_invalid_or_incomplete_claims_are_401(bad):
    assert status_of(bad) == 401


def test_valid_token_of_someone_not_on_the_allowlist_is_403():
    assert status_of(claims(sub="someone-else")) == 403


def test_empty_allowlist_admits_nobody():
    assert status_of(claims(), policy(allowed_subs=frozenset())) == 403


def test_issuer_is_checked_when_configured():
    p = policy(issuer="https://issuer.example/pool")
    assert status_of(claims(), p) == 200
    assert status_of(claims(iss="https://evil.example"), p) == 401
    assert status_of(claims(iss=None), p) == 401


def test_aud_is_accepted_in_place_of_client_id():
    assert status_of(claims(client_id=None, aud=CLIENT)) == 200
    assert status_of(claims(client_id=None, aud="other")) == 401


# ---- through the app (Mangum puts the Lambda event in the ASGI scope) --------------------------------------
def lambda_client(tmp_path, p: ClaimsPolicy, event_claims):
    settings = demo_settings(verifier=DENY_ALL, staging_dir=tmp_path / "s", seed=True)
    settings.claims = p
    app = create_app(settings)

    class Wrap:  # what Mangum does: expose the raw event as scope["aws.event"]
        def __init__(self, inner):
            self.inner = inner

        async def __call__(self, scope, receive, send):
            if scope["type"] == "http":
                scope["aws.event"] = {"requestContext": {"authorizer": {"jwt": {"claims": event_claims}}}}
            await self.inner(scope, receive, send)

    return TestClient(Wrap(app))


def test_app_serves_the_owner_from_authorizer_claims_without_an_authorization_header(tmp_path):
    c = lambda_client(tmp_path, policy(), claims())
    assert c.get("/v1/dashboard", params={"month": "2026-12"}).status_code == 200


@pytest.mark.parametrize("event_claims, status", [(claims(sub="intruder"), 403), (claims(token_use="id"), 401),
                                                  (claims(exp=str(int(NOW) - 5)), 401), ({}, 401)])
def test_app_rejects_bad_claims(tmp_path, event_claims, status):
    c = lambda_client(tmp_path, policy(), event_claims)
    r = c.get("/v1/dashboard", params={"month": "2026-12"})
    assert r.status_code == status and r.json()["error"]["traceId"]


def test_app_ignores_a_bearer_header_in_claims_mode(tmp_path):
    c = lambda_client(tmp_path, policy(), claims(sub="intruder"))
    assert c.get("/v1/dashboard", headers={"Authorization": "Bearer anything"}).status_code == 403


def test_without_a_claims_policy_the_local_bearer_path_is_unchanged(tmp_path):
    settings = demo_settings(verifier=DENY_ALL, staging_dir=tmp_path / "s", seed=True)
    assert TestClient(create_app(settings)).get("/v1/dashboard").status_code == 401
