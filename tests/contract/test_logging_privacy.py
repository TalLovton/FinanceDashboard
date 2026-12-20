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


# Hex letters only: a pinned trace id can never contain a digit sequence that looks like an amount.
PINNED_TRACE = "abcdefabcdefabcd"


def leaks(text: str) -> list[str]:
    """Sensitive strings present in `text`. Amounts must match as whole tokens: random ids (uuid, hex) in a log line
    can contain "660" inside a longer word by chance and that is not a leak. Merchant names match anywhere."""
    found = []
    for s in sorted(_sensitive()):
        pattern = rf"(?<![\w.,-]){re.escape(s)}(?![\w.,-])" if re.fullmatch(r"[\d.,]+", s) else re.escape(s)
        if re.search(pattern, text):
            found.append(s)
    return found


def test_the_detector_ignores_digits_inside_random_ids_but_finds_real_amounts():
    assert leaks('POST /v1/imports/fe3956e8-8dda-4a7c-a2d9-e140693d6608/commit trace=abcdef') == []
    assert leaks("charged 660 today") == ["660"]
    assert leaks("amount=660 status=ok") == ["660"]
    assert leaks("שכירות") == ["שכירות"]


def test_logs_never_contain_merchants_amounts_or_tokens(app, client, auth, token, caplog):
    app.state.settings.trace_id = lambda: PINNED_TRACE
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
    assert f"trace={PINNED_TRACE}" in text  # the pinned id is what got logged
    assert any(r.name == "owner.access" for r in caplog.records)  # the access log ran, and stayed clean
    assert leaks(text) == []
    assert token not in text and "delta.csv" not in text
