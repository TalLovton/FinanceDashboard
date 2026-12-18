import json
from pathlib import Path

import jsonschema

from tests.contract.conftest import EXPECTED, MONTH

SCHEMA = json.loads((Path(__file__).resolve().parents[2] / "docs/contracts/dashboard-snapshot.schema.json").read_text())


def test_dashboard_validates_and_matches_t03(client, auth):
    r = client.get("/v1/dashboard", params={"month": MONTH}, headers=auth)
    assert r.status_code == 200
    body = r.json()
    jsonschema.validate(body, SCHEMA)
    k = body["kpis"]
    assert k["expense"] == EXPECTED["expense"]
    assert k["priorComparable"] == EXPECTED["priorComparable"]
    assert k["averageDaily"] == EXPECTED["averageDaily"]
    assert k["netCashflow"] == EXPECTED["netCashflow"]
    assert k["bankBalance"] is None
    assert body["plan"]["remainingBudget"] == EXPECTED["remainingBudget"]


def test_dashboard_stale_version_is_409(client, auth):
    r = client.get("/v1/dashboard", params={"month": MONTH, "version": "deadbeefdeadbeef"}, headers=auth)
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "VERSION_MISMATCH"


def test_dashboard_unknown_source_is_422_envelope(client, auth):
    r = client.get("/v1/dashboard", params={"month": MONTH, "sourceId": "ZZ"}, headers=auth)
    assert r.status_code == 422
    assert set(r.json()["error"]) == {"code", "message", "traceId"}


def test_dashboard_bad_month_is_422(client, auth):
    assert client.get("/v1/dashboard", params={"month": "2026-13"}, headers=auth).status_code == 422


def test_trend_months_trims_to_the_latest_months_without_changing_anything_else(client, auth):
    full = client.get("/v1/dashboard", params={"month": MONTH}, headers=auth).json()
    assert len(full["trend"]) >= 3
    for months in (3, 6, 12):
        r = client.get("/v1/dashboard", params={"month": MONTH, "months": months}, headers=auth)
        assert r.status_code == 200
        snap = r.json()
        assert snap["trend"] == full["trend"][-months:] and snap["trend"][-1]["month"] == MONTH
        assert {k: v for k, v in snap.items() if k != "trend"} == {k: v for k, v in full.items() if k != "trend"}


def test_trend_months_rejects_other_values(client, auth):
    for bad in ("1", "2", "13", "0", "-3", "abc"):
        r = client.get("/v1/dashboard", params={"month": MONTH, "months": bad}, headers=auth)
        assert r.status_code == 422, bad
