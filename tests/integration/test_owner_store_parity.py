"""OwnerStorePort: the SQLite store and the DynamoDB + S3 store behave the same."""
from __future__ import annotations

import sqlite3
from datetime import UTC, datetime

import boto3
import pytest

from services.adapters.dynamo_owner_store import DynamoOwnerStore
from services.adapters.object_store import S3ObjectStore
from services.owner.store import OwnerStore
from tests.integration.conftest import REGION, TABLE

NOW = datetime(2026, 12, 15, 12, 0, tzinfo=UTC)


@pytest.fixture(params=["sqlite", "dynamo"])
def store(request, tmp_path):
    if request.param == "sqlite":
        return OwnerStore(sqlite3.connect(":memory:", isolation_level=None), tmp_path / "staging")
    ddb = request.getfixturevalue("ddb")
    s3 = boto3.client("s3", region_name=REGION)
    s3.create_bucket(Bucket="bkt", CreateBucketConfiguration={"LocationConstraint": REGION})
    return DynamoOwnerStore(ddb, TABLE, S3ObjectStore(s3, "bkt"))


def test_idempotency_replay_and_expiry(store):
    assert store.get_idempotent("k", 100) is None
    store.put_idempotent("k", "hash", 202, {"jobId": "j"}, expires_at=200)
    rec = store.get_idempotent("k", 100)
    assert (rec.request_hash, rec.status, rec.response) == ("hash", 202, {"jobId": "j"})
    assert store.get_idempotent("k", 201) is None  # expired


def test_staged_upload_roundtrip_and_discard(store):
    iid = store.stage("B1", ".csv", b"a,b\n1,2", NOW)
    assert store.staged(iid) == ("B1", ".csv", b"a,b\n1,2")
    assert store.staged("nope") is None
    store.discard(iid)
    assert store.staged(iid) is None


def test_job_lifecycle(store):
    jid = store.create_job(NOW)
    job = store.get_job(jid)
    assert (job.status, job.stage, job.data_version, job.counts, job.error_code) == ("running", "commit", None, None, None)
    store.finish_job(jid, "complete", "v1", {"new": 3, "pendingReview": 0})
    job = store.get_job(jid)
    assert (job.status, job.stage, job.data_version, job.counts) == ("complete", "done", "v1", {"new": 3, "pendingReview": 0})
    jid2 = store.create_job(NOW)
    store.finish_job(jid2, "failed", None, None, "COMMIT_FAILED")
    assert store.get_job(jid2).error_code == "COMMIT_FAILED" and store.get_job("nope") is None
