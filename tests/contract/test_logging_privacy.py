import csv
import io
import logging
import re

from tests.contract.conftest import FIXTURES, MONTH


def _sensitive() -> set[str]:
    out = set()
    for name in ("bank.csv", "delta.csv"):
        for row in csv.DictReader(io.StringIO((FIXTURES / name).read_text(encoding="utf-8-sig"))):
            out.add(row["alias"])
            out.add(row["amount_ils"].lstrip("-"))
    out.discard("")
    return {s for s in out if len(s) >= 3}


def test_logs_never_contain_merchants_amounts_or_tokens(client, auth, token, caplog):
    caplog.set_level(logging.DEBUG)
    client.get("/v1/dashboard", params={"month": MONTH}, headers=auth)
    client.get("/v1/transactions", headers=auth)
    data = (FIXTURES / "delta.csv").read_bytes()
    iid = client.post("/v1/imports", data={"sourceId": "C1"}, files={"file": ("delta.csv", data)},
                      headers=auth).json()["importId"]
    p = client.post(f"/v1/imports/{iid}/preview", headers=auth).json()
    client.post(f"/v1/imports/{iid}/commit", json={"previewVersion": p["previewVersion"], "allowPartial": False},
                headers={**auth, "Idempotency-Key": "log-1"})
    text = "\n".join(r.getMessage() for r in caplog.records)
    # trace ids are random hex and can contain a short amount like "300" by chance (a ~7% flake): they carry no data
    text = re.sub(r"trace=[0-9a-f]+", "trace=<id>", text)
    assert any(r.name == "owner.access" for r in caplog.records)  # the access log ran, and stayed clean
    for s in _sensitive():
        assert s not in text, s
    assert token not in text and "delta.csv" not in text
