"""Ingest handler on moto: S3 event -> PREVIEW only (job needs_review); re-delivery; bad uploads; logging.

The end-to-end cloud flow (presign -> upload -> preview -> commit -> dashboard) is tests/integration/test_cloud_upload.py."""
from __future__ import annotations

import hashlib
import logging
import uuid

import boto3
import pytest

from services.adapters.dynamo_table import DynamoTable
from services.adapters.object_store import S3ObjectStore
from services.adapters.projection_store import ProjectionStore
from services.ingest import handler as ingest
from services.ingest.pipeline import Deps
from services.adapters.cloud_uploads import upload_key
from tests.integration.conftest import AS_OF, COVERAGE, FIXTURES, REGION, SOURCES, TABLE, manifest_plan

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


def announce(env, name: str, source: str = "B1", *, data: bytes | None = None, ext: str | None = None,
             sha: str | None = None, put_object: bool = True) -> str:
    """What the Owner API records at presign time, plus the object the browser then uploads. Returns the S3 key."""
    data = (FIXTURES / name).read_bytes() if data is None else data
    import_id = str(uuid.uuid4())
    key = upload_key(env[1].household, import_id)
    env[1].put(env[1].pk("STAGED"), f"UP#{import_id}", {
        "sourceId": source, "ext": ext or ("." + name.rsplit(".", 1)[-1]), "size": len(data),
        "sha256": sha or hashlib.sha256(data).hexdigest(), "key": key, "createdAt": "2026-12-15T12:00:00+00:00",
        "expiresAt": 4_000_000_000})
    if put_object:
        env[2].put(key, data)
    return key


def run(env, key: str, etag: str = ETAG) -> dict:
    deps, table, objects, _ = env
    return ingest.process_event(event(key, etag), deps, table, objects)["results"][0]


def test_object_created_builds_a_preview_and_commits_nothing(env):
    key = announce(env, "bank.csv")
    r = run(env, key)
    assert r["status"] == "needs_review" and r["errorCode"] is None and r["jobId"] == key.rsplit("/", 1)[-1]
    assert env[0].repo.list_all() == [] and env[0].projection.current_version() is None  # preview only
    job = env[1].get(env[1].pk("JOBS"), f"JOB#{r['jobId']}")
    assert (job["status"], job["stage"]) == ("needs_review", "preview")


def test_a_redelivered_event_is_a_noop(env):
    key = announce(env, "bank.csv")
    first = run(env, key)
    again = run(env, key)
    assert again == {"status": "duplicate_delivery", "jobId": first["jobId"]}
    assert env[0].repo.list_all() == []


def test_a_bad_file_fails_its_job_and_changes_nothing(env):
    key = announce(env, "broken", data=b"id,source\n1,B1\n", ext=".csv")
    bad = run(env, key)
    assert bad["status"] == "failed" and bad["errorCode"]
    assert env[0].projection.current_version() is None and env[0].repo.list_all() == []
    assert run(env, announce(env, "m", data=b"x", ext=".xlsm"), '"m"')["status"] == "failed"


def test_the_object_must_match_what_was_announced(env):
    data = (FIXTURES / "bank.csv").read_bytes()
    assert run(env, announce(env, "bank.csv", sha="0" * 64))["errorCode"] == "HASH_MISMATCH"
    key = announce(env, "bank.csv")
    env[2].put(key, data + b"\n")  # a different object under the announced key
    assert run(env, key, '"swap"')["errorCode"] == "HASH_MISMATCH"


@pytest.mark.parametrize("make, code", [
    (lambda env: "elsewhere/h/" + str(uuid.uuid4()), "BAD_KEY"),
    (lambda env: "inbox/B1/bank.csv", "BAD_KEY"),  # the old inbox/<source>/<file> shape is gone
    (lambda env: "inbox/other/" + str(uuid.uuid4()), "BAD_KEY"),  # another household
    (lambda env: "inbox/h/" + str(uuid.uuid4()), "UNKNOWN_UPLOAD"),  # nothing was announced
    (lambda env: announce(env, "bank.csv", put_object=False), "OBJECT_MISSING"),
    (lambda env: announce(env, "bank.csv", source="ZZ"), "UNKNOWN_SOURCE"),
])
def test_bad_keys_and_missing_objects_fail_cleanly(env, make, code):
    r = run(env, make(env))
    assert (r["status"], r["errorCode"]) == ("failed", code)


def test_logs_carry_only_operation_status_and_timing(env, caplog):
    caplog.set_level(logging.DEBUG)
    key = announce(env, "bank.csv")
    run(env, key)
    # our own loggers; botocore's DEBUG wire log is a library setting (Lambda's root level is WARNING, never enabled here)
    text = "\n".join(r.getMessage() for r in caplog.records if r.name == "ingest")
    assert "bank.csv" not in text and "inbox/" not in text and key.rsplit("/", 1)[-1] not in text
    assert "status=needs_review" in text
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
