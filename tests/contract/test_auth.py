import pytest

from services.owner.app import create_app  # noqa: F401  (import check)


def _v1_routes(app):
    out = []
    for r in app.routes:
        if getattr(r, "path", "").startswith("/v1"):
            for m in sorted(r.methods - {"HEAD", "OPTIONS"}):
                out.append((m, r.path))
    return out


def test_route_table_has_the_contract_routes(app):
    got = {f"{m} {p}" for m, p in _v1_routes(app)}
    assert got == {
        "GET /v1/dashboard", "GET /v1/transactions", "PATCH /v1/transactions/{id}", "GET /v1/plan/{month}",
        "PUT /v1/plan/{month}", "GET /v1/export",
        "POST /v1/imports", "POST /v1/imports/uploads", "POST /v1/imports/{id}/preview", "POST /v1/imports/{id}/commit",
        "GET /v1/jobs/{id}", "POST /v1/sync",
    }


def test_every_v1_route_requires_a_token(client, app):
    for method, path in _v1_routes(app):
        url = path.replace("{id}", "x").replace("{month}", "2026-12")
        r = client.request(method, url)
        assert r.status_code == 401, (method, path)
        assert r.json()["error"]["code"] == "UNAUTHORIZED"
        assert r.json()["error"]["traceId"] == r.headers["X-Trace-Id"]


def test_wrong_token_is_401(client, app):
    for method, path in _v1_routes(app):
        url = path.replace("{id}", "x").replace("{month}", "2026-12")
        r = client.request(method, url, headers={"Authorization": "Bearer wrong"})
        assert r.status_code == 401, (method, path)


def test_household_is_not_a_client_input(client, auth):
    r = client.get("/v1/dashboard", params={"month": "2026-12", "householdId": "other"}, headers=auth)
    assert r.status_code == 200  # unknown parameter is ignored; household comes from the token subject
