"""Cloud upload path on moto: presigned POST constraints, and presign -> upload -> S3 event -> preview job -> commit ->
new dataVersion -> dashboard, all through the Owner Lambda (Mangum -> FastAPI -> Dynamo/S3). No real AWS call."""
from __future__ import annotations

import base64
import hashlib
import json
import time
import uuid
from datetime import UTC, datetime

import boto3
import pytest
from mangum import Mangum

from services.adapters.cloud_uploads import S3Presigner, upload_key
from services.adapters.dynamo_table import DynamoTable
from services.adapters.object_store import S3ObjectStore
from services.ingest import handler as ingest
from services.owner import lambda_handler as lh
from tests.integration.conftest import FIXTURES, MONTH, REGION, TABLE

BUCKET = "bkt"
CSV = "text/csv"
CLAIMS = {"sub": "owner-1", "token_use": "access", "client_id": "cid"}


@pytest.fixture
def cloud(ddb):
    s3 = boto3.client("s3", region_name=REGION)
    s3.create_bucket(Bucket=BUCKET, CreateBucketConfiguration={"LocationConstraint": REGION})
    cfg = {"TABLE_NAME": TABLE, "BUCKET_NAME": BUCKET, "OWNER_SUBS": "owner-1", "COGNITO_CLIENT_IDS": "cid"}
    app = lh.build_app(cfg, ddb=ddb, s3=s3)
    from services.adapters.dynamo_repo import DynamoRepository
    from tests.integration.conftest import manifest_plan

    DynamoRepository(ddb, TABLE).save_plan_version(manifest_plan())
    return Mangum(app, lifespan="off"), ddb, s3


def call(m, path: str, method: str = "GET", body: dict | None = None, query: str = "", headers: dict | None = None):
    event = {"version": "2.0", "routeKey": "$default", "rawPath": path, "rawQueryString": query,
             "headers": {"host": "x.example", "content-type": "application/json", **(headers or {})},
             "requestContext": {"http": {"method": method, "path": path, "sourceIp": "127.0.0.1",
                                         "protocol": "HTTP/1.1", "userAgent": "t"},
                                "authorizer": {"jwt": {"claims": {**CLAIMS, "exp": str(int(time.time()) + 600)}}},
                                "stage": "$default"},
             "body": json.dumps(body) if body is not None else None, "isBase64Encoded": False}
    r = m(event, None)
    return r["statusCode"], (json.loads(r["body"]) if r.get("body") else None)


def start(m, data: bytes, source="B1", content_type=CSV):
    return call(m, "/v1/imports/uploads", "POST", {"sourceId": source, "sha256": hashlib.sha256(data).hexdigest(),
                                                   "sizeBytes": len(data), "contentType": content_type})


def policy_of(fields: dict) -> dict:
    return json.loads(base64.b64decode(fields["policy"]))


# ---- presign constraints -------------------------------------------------------------------------------------
def test_presigned_post_pins_key_type_size_encryption_and_a_short_expiry(cloud):
    m, _, _ = cloud
    data = (FIXTURES / "bank.csv").read_bytes()
    status, body = start(m, data)
    assert status == 201 and body["sizeBytes"] == len(data)
    up, key = body["upload"], upload_key("h", body["importId"])
    assert up["maxBytes"] == len(data) and 0 < up["expiresInSeconds"] <= 300 and BUCKET in up["url"]
    pol = policy_of(up["fields"])
    conds = pol["conditions"]
    assert {"bucket": BUCKET} in conds and {"key": key} in conds  # exact key: inbox/<household>/<importId>
    assert {"Content-Type": CSV} in conds and {"x-amz-server-side-encryption": "AES256"} in conds
    assert ["content-length-range", len(data), len(data)] in conds  # exact declared size, never above the limit
    expires = datetime.fromisoformat(pol["expiration"].replace("Z", "+00:00"))
    assert 0 < (expires - datetime.now(UTC)).total_seconds() <= 300
    assert up["fields"]["key"] == key and key.startswith("inbox/h/")


def test_presign_rejects_bad_requests_and_records_nothing(cloud):
    m, ddb, _ = cloud
    ok = {"sourceId": "B1", "sha256": "a" * 64, "sizeBytes": 100, "contentType": CSV}
    cases = [({**ok, "sourceId": "ZZ"}, 422, "UNKNOWN_SOURCE"), ({**ok, "contentType": "application/zip"}, 422, "UNSUPPORTED_TYPE"),
             ({**ok, "sizeBytes": 10 * 1024 * 1024 + 1}, 413, "FILE_TOO_LARGE"), ({**ok, "sizeBytes": 0}, 422, "VALIDATION_ERROR"),
             ({**ok, "sha256": "xyz"}, 422, "VALIDATION_ERROR"), ({**ok, "extra": 1}, 422, "VALIDATION_ERROR")]
    for body, status, code in cases:
        s, b = call(m, "/v1/imports/uploads", "POST", body)
        assert (s, b["error"]["code"]) == (status, code), body
    t = DynamoTable(ddb, TABLE)
    assert t.query(t.pk("STAGED")) == []


def test_the_household_is_never_taken_from_the_client(cloud):
    m, ddb, _ = cloud
    s, _ = call(m, "/v1/imports/uploads", "POST", {"sourceId": "B1", "sha256": "b" * 64, "sizeBytes": 10,
                                                   "contentType": CSV, "household": "other"})
    assert s == 422  # unknown field refused
    _, body = start(m, b"x" * 10)
    assert body["upload"]["fields"]["key"] == f"inbox/h/{body['importId']}"


def test_presigner_rejects_an_expiry_above_five_minutes():
    with pytest.raises(ValueError):
        S3Presigner(object(), BUCKET, expires_in=301)
    with pytest.raises(ValueError):
        S3Presigner(boto3.client("s3", region_name=REGION), BUCKET).create("k", CSV, 10 * 1024 * 1024 + 1)


def test_multipart_is_refused_in_cloud_mode(cloud):
    m, _, _ = cloud
    event_body = ("--b\r\nContent-Disposition: form-data; name=\"sourceId\"\r\n\r\nB1\r\n--b\r\n"
                  "Content-Disposition: form-data; name=\"file\"; filename=\"a.csv\"\r\nContent-Type: text/csv\r\n\r\nx\r\n--b--\r\n")
    event = {"version": "2.0", "routeKey": "$default", "rawPath": "/v1/imports", "rawQueryString": "",
             "headers": {"host": "x.example", "content-type": "multipart/form-data; boundary=b"},
             "requestContext": {"http": {"method": "POST", "path": "/v1/imports", "sourceIp": "127.0.0.1",
                                         "protocol": "HTTP/1.1", "userAgent": "t"},
                                "authorizer": {"jwt": {"claims": {**CLAIMS, "exp": str(int(time.time()) + 600)}}},
                                "stage": "$default"},
             "body": event_body, "isBase64Encoded": False}
    r = m(event, None)
    assert r["statusCode"] == 409 and json.loads(r["body"])["error"]["code"] == "PRESIGNED_UPLOAD_REQUIRED"


# ---- end to end (T09 path in cloud mode) ---------------------------------------------------------------------
def s3_event(key: str, etag: str) -> dict:
    return {"Records": [{"eventSource": "aws:s3", "s3": {"bucket": {"name": BUCKET},
                                                         "object": {"key": key, "eTag": etag}}}]}


def test_presign_upload_preview_commit_and_dashboard(cloud):
    m, ddb, s3 = cloud
    data = (FIXTURES / "bank.csv").read_bytes()
    _, created = start(m, data)
    import_id, key = created["importId"], created["upload"]["fields"]["key"]

    # the browser's POST to S3 is simulated by its effect: the object under the presigned key
    s3.put_object(Bucket=BUCKET, Key=key, Body=data)

    # S3 ObjectCreated -> Ingest: preview only
    from services import runtime
    from services.config import LambdaConfig

    deps = runtime.build_deps(LambdaConfig(TABLE, BUCKET), ddb)
    out = ingest.process_event(s3_event(key, '"e1"'), deps, DynamoTable(ddb, TABLE), S3ObjectStore(s3, BUCKET))
    assert out["results"][0]["status"] == "needs_review" and out["results"][0]["jobId"] == import_id
    assert deps.repo.list_all() == [] and deps.projection.current_version() is None
    _, job = call(m, f"/v1/jobs/{import_id}")
    assert (job["status"], job["stage"], job["errorCode"]) == ("needs_review", "preview", None)

    # explicit confirm: preview, then commit with an Idempotency-Key
    status, prev = call(m, f"/v1/imports/{import_id}/preview", "POST")
    assert status == 200 and prev["rowCount"] > 0
    idem = {"idempotency-key": str(uuid.uuid4())}
    status, acc = call(m, f"/v1/imports/{import_id}/commit", "POST",
                       {"previewVersion": prev["previewVersion"], "allowPartial": False}, headers=idem)
    assert status == 202
    _, done = call(m, f"/v1/jobs/{acc['jobId']}")
    version = done["dataVersion"]
    assert done["status"] in ("complete", "needs_review") and version
    assert deps.projection.current_version() == version and len(deps.repo.list_all()) > 0

    # the dashboard (served from CURRENT) shows the new version; the staged file is gone (D9)
    status, dash = call(m, "/v1/dashboard", query=f"month={MONTH}")
    assert status == 200 and dash["dataVersion"] == version
    assert S3ObjectStore(s3, BUCKET).get(key) is None
    # the same commit retried replays the stored answer
    assert call(m, f"/v1/imports/{import_id}/commit", "POST",
                {"previewVersion": prev["previewVersion"], "allowPartial": False}, headers=idem)[1] == acc


def test_a_tampered_upload_never_reaches_the_ledger(cloud):
    m, ddb, s3 = cloud
    data = (FIXTURES / "bank.csv").read_bytes()
    _, created = start(m, data)
    key = created["upload"]["fields"]["key"]
    s3.put_object(Bucket=BUCKET, Key=key, Body=data + b"\n9,B1,tampered\n")
    from services import runtime
    from services.config import LambdaConfig

    deps = runtime.build_deps(LambdaConfig(TABLE, BUCKET), ddb)
    out = ingest.process_event(s3_event(key, '"e2"'), deps, DynamoTable(ddb, TABLE), S3ObjectStore(s3, BUCKET))
    assert out["results"][0]["errorCode"] == "HASH_MISMATCH"
    _, job = call(m, f"/v1/jobs/{created['importId']}")
    assert job["status"] == "failed" and deps.repo.list_all() == []
