"""Ingest handler on moto: S3 event -> import -> new projection version; re-delivery; bad file; logging; owner Lambda."""
from __future__ import annotations

import json
import logging
import sys

import boto3
import pytest

from services.adapters.dynamo_table import DynamoTable
from services.adapters.object_store import S3ObjectStore
from services.adapters.projection_store import ProjectionStore
from services.ingest import handler as ingest
from services.ingest.pipeline import Deps
from tests.integration.conftest import AS_OF, COVERAGE, FIXTURES, MONTH, REGION, SOURCES, TABLE, manifest_plan

BUCKET = "bkt"
ETAG = '"abc123"'


@pytest.fixture
def env(ddb, dynamo_repo, clock):
    s3 = boto3.client("s3", region_name=REGION)
    s3.create_bucket(Bucket=BUCKET, CreateBucketConfiguration={"LocationConstraint": REGION})
    dynamo_repo.save_plan_version(manifest_plan())
    deps = Deps(dynamo_repo, SOURCES, COVERAGE, lambda: AS_OF, clock, ProjectionStore(ddb, TABLE), demo=True)
    return deps, DynamoTable(ddb, TABLE), S3ObjectStore(s3, BUCKET), s3


def event(key: str, etag: str = ETAG) -> dict:
    return {"Records": [{"eventSource": "aws:s3", "s3": {"bucket": {"name": BUCKET},
                                                         "object": {"key": key, "eTag": etag}}}]}


def put(env, key: str, name: str) -> None:
    env[2].put(key, (FIXTURES / name).read_bytes())


def run(env, key: str, etag: str = ETAG) -> dict:
    deps, table, objects, _ = env
    return ingest.process_event(event(key, etag), deps, table, objects)["results"][0]


def test_object_created_imports_and_publishes_a_new_version(env):
    put(env, "inbox/B1/bank.csv", "bank.csv")
    put(env, "inbox/C1/card.xlsx", "card.xlsx")
    r1, r2 = run(env, "inbox/B1/bank.csv"), run(env, "inbox/C1/card.xlsx", '"e2"')
    assert r1["status"] == "complete" and r2["status"] == "complete" and r2["dataVersion"] != r1["dataVersion"]
    page = env[0].projection.read(MONTH)
    assert page["dataVersion"] == r2["dataVersion"]
    assert page["month"] == MONTH
    job = env[1].get(env[1].pk("JOBS"), f"JOB#{r2['jobId']}")
    assert job["status"] == "complete" and job["dataVersion"] == r2["dataVersion"]


def test_a_redelivered_event_is_a_noop(env):
    put(env, "inbox/B1/bank.csv", "bank.csv")
    first = run(env, "inbox/B1/bank.csv")
    count, version = len(env[0].repo.list_all()), env[0].projection.current_version()
    again = run(env, "inbox/B1/bank.csv")
    assert again == {"status": "duplicate_delivery", "jobId": first["jobId"]}
    assert len(env[0].repo.list_all()) == count and env[0].projection.current_version() == version


def test_the_same_file_under_a_new_etag_changes_nothing(env):
    put(env, "inbox/B1/bank.csv", "bank.csv")
    first = run(env, "inbox/B1/bank.csv")
    second = run(env, "inbox/B1/bank.csv", '"other"')
    assert second["status"] == "duplicate_file"
    assert env[0].projection.current_version() == first["dataVersion"]


def test_a_bad_file_fails_its_job_and_keeps_the_previous_version(env):
    put(env, "inbox/B1/bank.csv", "bank.csv")
    good = run(env, "inbox/B1/bank.csv")
    env[2].put("inbox/B1/broken.csv", b"id,source\n1,B1\n")
    bad = run(env, "inbox/B1/broken.csv", '"bad"')
    assert bad["status"] == "failed" and bad["errorCode"]
    assert env[0].projection.current_version() == good["dataVersion"]
    before = len(env[0].repo.list_all())
    env[2].put("inbox/B1/macro.xlsm", b"x")
    assert run(env, "inbox/B1/macro.xlsm", '"m"')["status"] == "failed"
    assert len(env[0].repo.list_all()) == before


@pytest.mark.parametrize("key, code", [("elsewhere/B1/bank.csv", "BAD_KEY"), ("inbox/B1/missing.csv", "OBJECT_MISSING"),
                                       ("inbox/ZZ/bank.csv", "UNKNOWN_SOURCE")])
def test_bad_keys_and_missing_objects_fail_cleanly(env, key, code):
    if code == "UNKNOWN_SOURCE":
        put(env, key, "bank.csv")
    r = run(env, key)
    assert (r["status"], r["errorCode"]) == ("failed", code)


def test_logs_carry_only_operation_status_counts_and_timing(env, caplog):
    caplog.set_level(logging.DEBUG)
    put(env, "inbox/B1/bank.csv", "bank.csv")
    run(env, "inbox/B1/bank.csv")
    # our own loggers; botocore's DEBUG wire log is a library setting (Lambda's root level is WARNING, never enabled here)
    text = "\n".join(r.getMessage() for r in caplog.records if r.name == "ingest")
    assert "bank.csv" not in text and "inbox/" not in text and "status=complete" in text
    from tests.contract.test_logging_privacy import _sensitive

    assert not any(x in text for x in _sensitive())


def test_handler_entry_point_wires_from_environment(monkeypatch, ddb):
    monkeypatch.setenv("TABLE_NAME", TABLE)
    monkeypatch.setenv("BUCKET_NAME", BUCKET)
    boto3.client("s3", region_name=REGION).create_bucket(
        Bucket=BUCKET, CreateBucketConfiguration={"LocationConstraint": REGION})
    ingest._state.clear()
    try:
        assert ingest.handler({"Records": []}) == {"processed": 0, "results": []}
    finally:
        ingest._state.clear()


def test_missing_configuration_names_the_variable_never_a_value(monkeypatch):
    from services.config import ConfigError, owner_config

    for k in ("TABLE_NAME", "BUCKET_NAME", "OWNER_SUBS", "COGNITO_CLIENT_IDS"):
        monkeypatch.delenv(k, raising=False)
    with pytest.raises(ConfigError, match="TABLE_NAME"):
        owner_config()
    with pytest.raises(ConfigError) as e:
        owner_config({"TABLE_NAME": "secret-table", "BUCKET_NAME": "secret-bucket"})
    assert "OWNER_SUBS" in str(e.value) and "secret" not in str(e.value)


# ---- the Owner Lambda end to end (Mangum -> FastAPI -> Dynamo/S3 on moto) -----------------------------------
def apigw_event(path: str, claims: dict, method: str = "GET", query: str = "") -> dict:
    return {"version": "2.0", "routeKey": "$default", "rawPath": path, "rawQueryString": query,
            "headers": {"host": "x.example", "content-type": "application/json"},
            "requestContext": {"http": {"method": method, "path": path, "sourceIp": "127.0.0.1",
                                        "protocol": "HTTP/1.1", "userAgent": "t"},
                               "authorizer": {"jwt": {"claims": claims}}, "stage": "$default"},
            "isBase64Encoded": False}


def test_owner_lambda_serves_the_published_projection_and_enforces_the_allowlist(env, monkeypatch):
    import time

    from services.owner import lambda_handler as lh

    put(env, "inbox/B1/bank.csv", "bank.csv")
    put(env, "inbox/C1/card.xlsx", "card.xlsx")
    run(env, "inbox/B1/bank.csv")
    version = run(env, "inbox/C1/card.xlsx", '"e2"')["dataVersion"]
    cfg = {"TABLE_NAME": TABLE, "BUCKET_NAME": BUCKET, "OWNER_SUBS": "owner-1", "COGNITO_CLIENT_IDS": "cid"}
    app = lh.build_app(cfg, ddb=env[0].projection._t._c, s3=env[3])
    m = lh.Mangum(app, lifespan="off")
    ok = {"sub": "owner-1", "token_use": "access", "client_id": "cid", "exp": str(int(time.time()) + 600)}
    r = m(apigw_event("/v1/dashboard", ok, query=f"month={MONTH}"), None)
    assert r["statusCode"] == 200 and json.loads(r["body"])["dataVersion"] == version
    assert m(apigw_event("/v1/dashboard", {**ok, "sub": "intruder"}), None)["statusCode"] == 403
    assert m(apigw_event("/v1/dashboard", {}), None)["statusCode"] == 401
    assert "moto" in sys.modules  # ran against the in-memory AWS, not the real one
