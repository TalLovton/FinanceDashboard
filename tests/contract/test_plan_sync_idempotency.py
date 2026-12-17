def _put(client, auth, month, body, key="k1"):
    return client.put(f"/v1/plan/{month}", json=body, headers={**auth, "Idempotency-Key": key})


BODY = {"plannedIncomeAgorot": 1500000, "savingsTargetAgorot": 350000, "allowDeficit": False}


def test_plan_requires_idempotency_key(client, auth):
    r = client.put("/v1/plan/2027-01", json=BODY, headers=auth)
    assert r.status_code == 400 and r.json()["error"]["code"] == "IDEMPOTENCY_KEY_REQUIRED"


def test_plan_t10_future_month_only(client, auth):
    before = client.get("/v1/dashboard", params={"month": "2026-12"}, headers=auth).json()["plan"]
    r = _put(client, auth, "2027-01", BODY)
    assert r.status_code == 200
    assert r.json()["savingsTargetAgorot"] == 350000 and r.json()["effectiveMonth"] == "2027-01"
    after = client.get("/v1/dashboard", params={"month": "2026-12"}, headers=auth).json()["plan"]
    assert after == before
    future = client.get("/v1/dashboard", params={"month": "2027-01"}, headers=auth)
    assert future.status_code == 422 and future.json()["error"]["code"] == "FUTURE_MONTH"


def test_plan_deficit_needs_approval(client, auth):
    r = _put(client, auth, "2027-01", {**BODY, "savingsTargetAgorot": 2000000})
    assert r.status_code == 422 and r.json()["error"]["code"] == "INVALID_PLAN"


def test_idempotency_replay_and_mismatch(client, auth):
    r1 = _put(client, auth, "2027-02", BODY, key="same")
    r2 = _put(client, auth, "2027-02", BODY, key="same")
    assert r1.status_code == r2.status_code == 200 and r1.json() == r2.json()
    r3 = _put(client, auth, "2027-02", {**BODY, "savingsTargetAgorot": 100}, key="same")
    assert r3.status_code == 409 and r3.json()["error"]["code"] == "IDEMPOTENCY_MISMATCH"
    again = _put(client, auth, "2027-02", BODY, key="same")
    assert again.json()["savingsTargetAgorot"] == 350000  # the mismatching body wrote nothing
    dec = client.get("/v1/dashboard", params={"month": "2026-12"}, headers=auth).json()["plan"]
    assert dec["savingsTarget"] == 300000


def test_sync_is_disabled(client, auth):
    r = client.post("/v1/sync", headers=auth)
    assert r.status_code == 409 and r.json()["error"]["code"] == "BANK_DISABLED"
