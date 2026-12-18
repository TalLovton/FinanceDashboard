from pathlib import Path

from tests.contract.conftest import EXPECTED, FIXTURES, MONTH


def _upload(client, auth, name="delta.csv", source="C1", data=None):
    data = data if data is not None else (FIXTURES / name).read_bytes()
    return client.post("/v1/imports", data={"sourceId": source}, files={"file": (name, data)}, headers=auth)


def _commit(client, auth, import_id, version, key="c1"):
    return client.post(f"/v1/imports/{import_id}/commit", json={"previewVersion": version, "allowPartial": False},
                       headers={**auth, "Idempotency-Key": key})


def test_import_flow_t09(client, auth):
    before = client.get("/v1/dashboard", params={"month": MONTH}, headers=auth).json()
    up = _upload(client, auth)
    assert up.status_code == 201
    iid = up.json()["importId"]
    pv = client.post(f"/v1/imports/{iid}/preview", headers=auth)
    assert pv.status_code == 200
    p = pv.json()
    assert p["rowCount"] == 1 and p["errors"] == [] and len(p["sample"]) <= 10 and p["previewVersion"]
    c = _commit(client, auth, iid, p["previewVersion"])
    assert c.status_code == 202
    job = client.get(f"/v1/jobs/{c.json()['jobId']}", headers=auth).json()
    assert job["status"] == "complete" and job["dataVersion"]
    after = client.get("/v1/dashboard", params={"month": MONTH}, headers=auth).json()
    assert after["dataVersion"] != before["dataVersion"] and after["dataVersion"] == job["dataVersion"]
    assert after["kpis"]["expense"] == EXPECTED["afterDelta"]["expense"]
    assert after["plan"]["remainingBudget"] == EXPECTED["afterDelta"]["remainingBudget"]
    # double click: same key replays, no extra rows
    again = _commit(client, auth, iid, p["previewVersion"])
    assert again.status_code == 202 and again.json() == c.json()
    rows = client.get("/v1/transactions", headers=auth).json()
    assert len(rows["items"]) <= 50
    # re-uploading the same file and committing under a new key is a no-op version-wise
    iid2 = _upload(client, auth).json()["importId"]
    p2 = client.post(f"/v1/imports/{iid2}/preview", headers=auth).json()
    c2 = _commit(client, auth, iid2, p2["previewVersion"], key="c2")
    j2 = client.get(f"/v1/jobs/{c2.json()['jobId']}", headers=auth).json()
    assert j2["dataVersion"] == after["dataVersion"]


def test_commit_with_stale_preview_version_is_409(client, auth):
    iid = _upload(client, auth).json()["importId"]
    client.post(f"/v1/imports/{iid}/preview", headers=auth)
    r = _commit(client, auth, iid, "stale")
    assert r.status_code == 409 and r.json()["error"]["code"] == "PREVIEW_VERSION_MISMATCH"


def test_upload_limits_and_types(client, auth):
    assert _upload(client, auth, name="x.xlsm", data=b"x").status_code == 422
    assert _upload(client, auth, source="ZZ").status_code == 422
    big = b"a" * (5 * 1024 * 1024 + 1)
    r = _upload(client, auth, name="big.csv", data=big)
    assert r.status_code == 413 and r.json()["error"]["code"] == "FILE_TOO_LARGE"


def test_preview_reports_bad_rows_by_number(client, auth):
    csv = ("id,source,date,kind,alias,category,amount_ils,currency,status,cycle\n"
           "C1-90,C1,2026-12-15,expense,x,other,notanumber,ILS,posted,C1-12\n").encode()
    iid = _upload(client, auth, name="bad.csv", data=csv).json()["importId"]
    p = client.post(f"/v1/imports/{iid}/preview", headers=auth).json()
    assert p["errors"] and "rowNumber" in p["errors"][0]


def test_unknown_import_and_job_are_404(client, auth):
    assert client.post("/v1/imports/nope/preview", headers=auth).status_code == 404
    assert client.get("/v1/jobs/nope", headers=auth).status_code == 404


def test_error_envelope_has_no_html_and_json_only(client, auth):
    r = client.get("/v1/nope", headers=auth)
    assert r.headers["content-type"].startswith("application/json")


def test_commit_with_row_errors_is_refused_until_partial_is_explicit(client, auth):
    hdr = "id,source,date,kind,alias,category,amount_ils,currency,status,cycle\n"
    body = "C1-900,C1,2026-12-14,expense,בדיקה,,-11,ILS,posted,\nC1-901,C1,2026-12-14,expense,בדיקה,,abc,ILS,posted,\n"
    iid = _upload(client, auth, "bad.csv", data=(hdr + body).encode()).json()["importId"]
    p = client.post(f"/v1/imports/{iid}/preview", headers=auth).json()
    assert [e["rowNumber"] for e in p["errors"]] == [3] and p["validRowCount"] == 1
    before = client.get("/v1/dashboard", params={"month": MONTH}, headers=auth).json()["dataVersion"]
    refused = _commit(client, auth, iid, p["previewVersion"], key="p1")
    assert refused.status_code == 422 and refused.json()["error"]["code"] == "PARTIAL_NOT_ALLOWED"
    assert client.get("/v1/dashboard", params={"month": MONTH}, headers=auth).json()["dataVersion"] == before
    ok = client.post(f"/v1/imports/{iid}/commit", json={"previewVersion": p["previewVersion"], "allowPartial": True},
                     headers={**auth, "Idempotency-Key": "p2"})
    assert ok.status_code == 202
    job = client.get(f"/v1/jobs/{ok.json()['jobId']}", headers=auth).json()
    assert job["counts"]["new"] == 1 and job["counts"]["rejected"] == 1
