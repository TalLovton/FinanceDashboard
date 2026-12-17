from tests.contract.conftest import EXPECTED


def _all(client, auth, **params):
    items, cursor = [], None
    while True:
        q = {**params, **({"cursor": cursor} if cursor else {})}
        r = client.get("/v1/transactions", params=q, headers=auth)
        assert r.status_code == 200
        body = r.json()
        assert len(body["items"]) <= 50
        items += body["items"]
        cursor = body["nextCursor"]
        if not cursor:
            return items


def test_list_pages_through_everything_once(client, auth):
    items = _all(client, auth)
    assert len(items) == EXPECTED["rows"]
    assert len({i["id"] for i in items}) == len(items)
    assert all(isinstance(i["amountAgorot"], int) for i in items)


def test_filters(client, auth):
    items = _all(client, auth, sourceId="B1")
    assert items and all(i["sourceId"] == "B1" for i in items)


def test_tampered_cursor_is_rejected(client, auth):
    r = client.get("/v1/transactions", params={"cursor": "AAAA"}, headers=auth)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "INVALID_CURSOR"


def test_patch_if_match_paths(client, auth):
    item = client.get("/v1/transactions", headers=auth).json()["items"][0]
    url = f"/v1/transactions/{item['id']}"
    body = {"categoryOverride": "dining"}
    assert client.patch(url, json=body, headers=auth).status_code == 412
    r = client.patch(url, json=body, headers={**auth, "If-Match": str(item["revision"] + 5)})
    assert r.status_code == 409 and r.json()["error"]["code"] == "REVISION_MISMATCH"
    r = client.patch(url, json=body, headers={**auth, "If-Match": str(item["revision"])})
    assert r.status_code == 200
    assert r.json()["category"] == "dining" and r.json()["revision"] == item["revision"] + 1
    r = client.patch(url, json=body, headers={**auth, "If-Match": str(item["revision"])})
    assert r.status_code == 409  # stale revision now


def test_patch_unknown_id_404_and_review_decision_501(client, auth):
    assert client.patch("/v1/transactions/nope", json={"categoryOverride": "dining"},
                        headers={**auth, "If-Match": "1"}).status_code == 404
    item = client.get("/v1/transactions", headers=auth).json()["items"][0]
    r = client.patch(f"/v1/transactions/{item['id']}", json={"reviewDecision": "keep"},
                     headers={**auth, "If-Match": str(item["revision"])})
    assert r.status_code == 501 and r.json()["error"]["code"] == "NOT_IMPLEMENTED"


def test_patch_invalid_category_is_422(client, auth):
    item = client.get("/v1/transactions", headers=auth).json()["items"][0]
    r = client.patch(f"/v1/transactions/{item['id']}", json={"categoryOverride": "not-a-category"},
                     headers={**auth, "If-Match": str(item["revision"])})
    assert r.status_code == 422
