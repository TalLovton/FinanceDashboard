"""GET /v1/export: owner-only CSV for Excel, guarded cells, no internal ids, and the restore round trip."""
import csv
import io
import secrets

from fastapi.testclient import TestClient

from services.owner.app import create_app
from services.owner.auth import FakeVerifier
from services.owner.demo import demo_settings
from tests.contract.conftest import EXPECTED, MONTH

HEADER = "id,source,date,kind,alias,category,amount_ils,currency,status,cycle"


def _rows(resp) -> list[dict[str, str]]:
    assert resp.content.startswith(b"\xef\xbb\xbf")
    return list(csv.DictReader(io.StringIO(resp.content.decode("utf-8-sig"), newline="")))


def test_export_requires_a_token(client):
    assert client.get("/v1/export", params={"format": "csv"}).status_code == 401


def test_export_is_a_bom_csv_download_that_is_not_cached(client, auth):
    r = client.get("/v1/export", params={"format": "csv"}, headers=auth)
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("text/csv") and "utf-8" in r.headers["content-type"].lower()
    assert r.headers["content-disposition"].startswith("attachment; filename=\"finance-export")
    assert r.headers["cache-control"] == "no-store"
    assert r.content.startswith(b"\xef\xbb\xbf" + HEADER.encode() + b"\r\n")
    rows = _rows(r)
    assert len(rows) == 31 and {x["source"] for x in rows} == {"B1", "C1"}


def test_export_filters_by_range_and_source(client, auth):
    dec = _rows(client.get("/v1/export", params={"from": "2026-12-01", "to": "2026-12-31", "format": "csv"},
                           headers=auth))
    assert dec and all("2026-12-01" <= x["date"] <= "2026-12-31" for x in dec)
    card = _rows(client.get("/v1/export", params={"sourceId": "C1", "format": "csv"}, headers=auth))
    assert len(card) == 17 and {x["source"] for x in card} == {"C1"}


def test_export_rejects_bad_requests(client, auth):
    def err(params):
        r = client.get("/v1/export", params=params, headers=auth)
        return r.status_code, r.json()["error"]["code"]

    assert err({"format": "xlsx"}) == (422, "UNSUPPORTED_FORMAT")
    assert err({"format": "csv", "from": "2026-12-31", "to": "2026-12-01"}) == (422, "INVALID_RANGE")
    assert err({"format": "csv", "sourceId": "NOPE"}) == (422, "UNKNOWN_SOURCE")
    assert client.get("/v1/export", params={"format": "csv", "from": "12/31"}, headers=auth).status_code == 422


def test_export_carries_no_internal_ids(client, auth):
    ids = {t["id"] for t in client.get("/v1/transactions", headers=auth).json()["items"]}
    body = client.get("/v1/export", params={"format": "csv"}, headers=auth).text
    assert ids and not any(i in body for i in ids)
    assert all(x["id"].startswith("X") for x in _rows(client.get("/v1/export", params={"format": "csv"}, headers=auth)))


def test_export_ids_are_stable_between_calls(client, auth):
    a = client.get("/v1/export", params={"format": "csv"}, headers=auth).content
    b = client.get("/v1/export", params={"format": "csv"}, headers=auth).content
    assert a == b


def test_hostile_imported_text_is_guarded_in_the_export(client, auth):
    hdr = "id,source,date,kind,alias,category,amount_ils,currency,status,cycle\n"
    evil = "C1-950,C1,2026-12-14,expense,=HYPERLINK(\"http://example.invalid\"),,-11,ILS,posted,\n"
    up = client.post("/v1/imports", data={"sourceId": "C1"}, files={"file": ("e.csv", (hdr + evil).encode())},
                     headers=auth).json()["importId"]
    p = client.post(f"/v1/imports/{up}/preview", headers=auth).json()
    client.post(f"/v1/imports/{up}/commit", json={"previewVersion": p["previewVersion"], "allowPartial": False},
                headers={**auth, "Idempotency-Key": "evil"})
    rows = _rows(client.get("/v1/export", params={"format": "csv", "sourceId": "C1"}, headers=auth))
    hostile = [x for x in rows if "HYPERLINK" in x["alias"]]
    assert len(hostile) == 1 and hostile[0]["alias"].startswith("'=") and hostile[0]["amount_ils"] == "-11.00"


def test_export_logs_only_the_row_count(app, client, auth, caplog):
    import logging
    import re

    from tests.contract.test_logging_privacy import leaks

    app.state.settings.trace_id = lambda: "abcdefabcdefabcd"
    caplog.set_level(logging.DEBUG)
    client.get("/v1/export", params={"format": "csv"}, headers=auth)
    records = [r for r in caplog.records if r.name == "owner.access"]
    assert records and "rows=31" in records[-1].getMessage()
    text = re.sub(r"trace=[0-9a-f]+", "trace=<id>", "\n".join(r.getMessage() for r in caplog.records))
    assert leaks(text) == [] and "export.csv" not in text


def _fresh_client(tmp_path):
    token = secrets.token_urlsafe(24)
    app = create_app(demo_settings(verifier=FakeVerifier({token: "owner-sub-test"}), staging_dir=tmp_path / "s2", seed=False))
    return TestClient(app), {"Authorization": f"Bearer {token}"}


def _import_file(c, h, source, data, key):
    iid = c.post("/v1/imports", data={"sourceId": source}, files={"file": ("export.csv", data)}, headers=h).json()["importId"]
    p = c.post(f"/v1/imports/{iid}/preview", headers=h).json()
    assert p["errors"] == [] and p["validRowCount"] == p["rowCount"]
    r = c.post(f"/v1/imports/{iid}/commit", json={"previewVersion": p["previewVersion"], "allowPartial": False},
               headers={**h, "Idempotency-Key": key})
    return c.get(f"/v1/jobs/{r.json()['jobId']}", headers=h).json()


def test_restore_round_trip_through_the_api(client, auth, tmp_path):
    month = client.get("/v1/dashboard", params={"month": MONTH}, headers=auth).json()
    fresh, fh = _fresh_client(tmp_path)
    with fresh:
        for src in ("B1", "C1"):
            data = client.get("/v1/export", params={"format": "csv", "sourceId": src}, headers=auth).content
            job = _import_file(fresh, fh, src, data, f"r-{src}")
            assert job["status"] == "complete" and job["counts"]["rejected"] == 0
        again = _import_file(fresh, fh, "C1", client.get("/v1/export", params={"format": "csv", "sourceId": "C1"},
                                                          headers=auth).content, "r-again")
        assert again["counts"]["new"] == 0 and again["counts"]["updated"] == 0   # same file again: nothing added
        restored = fresh.get("/v1/dashboard", params={"month": MONTH}, headers=fh).json()
    for key in ("expense", "netCashflow", "actualIncome", "cardNet"):
        assert restored["kpis"][key] == month["kpis"][key]
    assert restored["kpis"]["expense"] == EXPECTED["expense"]
    assert restored["categoryBreakdown"] == month["categoryBreakdown"]
