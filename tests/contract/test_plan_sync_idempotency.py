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


# ---- M5: parallel edits are detected with If-Match on the plan version ---------------------------
def _get(client, auth, month):
    return client.get(f"/v1/plan/{month}", headers=auth)


def test_get_plan_returns_the_plan_in_force_and_its_version(client, auth):
    r = _get(client, auth, "2026-12")
    assert r.status_code == 200
    body = r.json()
    assert body["effectiveMonth"] == "2026-09" and body["savingsTargetAgorot"] == 300000 and len(body["planVersion"]) == 16
    assert _get(client, auth, "2027-03").json()["planVersion"] == body["planVersion"]  # the same plan still applies
    assert client.get("/v1/plan/2026-13", headers=auth).status_code == 422


def test_get_plan_without_any_plan_is_404(client, auth):
    assert _get(client, auth, "2026-08").status_code == 404
    assert _get(client, auth, "2026-08").json()["error"]["code"] == "PLAN_NOT_SET"


def test_put_with_current_version_succeeds_and_returns_a_new_one(client, auth):
    cur = _get(client, auth, "2027-01").json()["planVersion"]
    r = client.put("/v1/plan/2027-01", json=BODY, headers={**auth, "Idempotency-Key": "a", "If-Match": f'"{cur}"'})
    assert r.status_code == 200 and r.json()["planVersion"] != cur
    assert _get(client, auth, "2027-01").json()["planVersion"] == r.json()["planVersion"]


def test_second_parallel_edit_with_the_old_version_is_409_and_writes_nothing(client, auth):
    cur = _get(client, auth, "2027-01").json()["planVersion"]
    first = client.put("/v1/plan/2027-01", json=BODY, headers={**auth, "Idempotency-Key": "p1", "If-Match": cur})
    assert first.status_code == 200
    second = client.put("/v1/plan/2027-01", json={**BODY, "savingsTargetAgorot": 100},
                        headers={**auth, "Idempotency-Key": "p2", "If-Match": cur})
    assert second.status_code == 409 and second.json()["error"]["code"] == "PLAN_VERSION_MISMATCH"
    assert second.json()["error"]["traceId"]
    assert _get(client, auth, "2027-01").json()["savingsTargetAgorot"] == 350000


def test_if_match_is_optional_but_must_be_well_formed(client, auth):
    assert _put(client, auth, "2027-04", BODY, key="nomatch").status_code == 200
    bad = client.put("/v1/plan/2027-04", json=BODY, headers={**auth, "Idempotency-Key": "b", "If-Match": "nope"})
    assert bad.status_code == 400 and bad.json()["error"]["code"] == "INVALID_IF_MATCH"


def test_if_match_when_nothing_is_set_yet_is_a_mismatch(client, auth):
    r = client.put("/v1/plan/2026-08", json=BODY, headers={**auth, "Idempotency-Key": "c", "If-Match": "0123456789abcdef"})
    assert r.status_code == 409 and r.json()["error"]["code"] == "PLAN_VERSION_MISMATCH"


def test_replay_of_a_successful_put_is_not_rechecked(client, auth):
    cur = _get(client, auth, "2027-05").json()["planVersion"]
    h = {**auth, "Idempotency-Key": "same-5", "If-Match": cur}
    a = client.put("/v1/plan/2027-05", json=BODY, headers=h)
    b = client.put("/v1/plan/2027-05", json=BODY, headers=h)   # connection lost: the client retries the same request
    assert a.status_code == b.status_code == 200 and a.json() == b.json()
