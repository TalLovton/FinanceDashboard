"""Ingest Lambda: S3 ObjectCreated (inbox/<sourceId>/<file>) -> import -> new projection version.

Idempotent on (key, etag): a re-delivered event is a no-op once the first delivery finished. A bad file fails its job and
leaves the ledger and CURRENT untouched. Logs: operation id, timing, counts and status only (never names or values).
"""
from __future__ import annotations

import logging
import time
import urllib.parse
import uuid
from typing import Any

from services.adapters.dynamo_table import DynamoTable
from services.adapters.object_store import S3ObjectStore
from services.config import ingest_config
from services.domain.errors import FileImportError
from services.ingest.pipeline import Deps, run_import

log = logging.getLogger("ingest")
INBOX = "inbox/"
_state: dict[str, Any] = {}


def _wire() -> tuple[Deps, Any, Any]:
    if not _state:
        from services import runtime

        cfg = ingest_config()
        ddb = runtime.boto_client("dynamodb")
        _state.update(deps=runtime.build_deps(cfg, ddb), table=DynamoTable(ddb, cfg.table_name),
                      objects=S3ObjectStore(runtime.boto_client("s3"), cfg.bucket_name))
    return _state["deps"], _state["table"], _state["objects"]


def handler(event: dict, context: Any = None) -> dict:
    deps, table, objects = _wire()
    return process_event(event, deps, table, objects)


def process_event(event: dict, deps: Deps, table: DynamoTable, objects: Any) -> dict:
    results = [_one(rec, deps, table, objects) for rec in event.get("Records", [])]
    return {"processed": len(results), "results": results}


def _one(rec: dict, deps: Deps, table: DynamoTable, objects: Any) -> dict:
    op, started = uuid.uuid4().hex[:12], time.monotonic()
    s3 = rec.get("s3", {})
    key = urllib.parse.unquote_plus(s3.get("object", {}).get("key", ""))
    etag = s3.get("object", {}).get("eTag", "") or s3.get("object", {}).get("etag", "")
    pk, sk = table.pk("JOBS"), f"OBJ#{key}#{etag}"
    prior = table.get(pk, sk)
    if prior and prior.get("state") == "done":
        log.info("ingest op=%s status=duplicate_delivery ms=%d", op, _ms(started))
        return {"status": "duplicate_delivery", "jobId": prior["jobId"]}
    job_id = prior["jobId"] if prior else str(uuid.uuid4())
    table.put(pk, sk, {"jobId": job_id, "state": "running"})
    outcome_status, counts, version, code = "failed", None, None, None
    try:
        parts = key.split("/")
        if not key.startswith(INBOX) or len(parts) != 3 or not parts[2]:
            code = "BAD_KEY"
        else:
            data = objects.get(key)
            if data is None:
                code = "OBJECT_MISSING"
            else:
                out = run_import(deps, parts[1], data, parts[2], allow_partial=False)
                outcome_status, counts, version, code = out.status, out.counts, out.data_version, out.error_code
    except FileImportError as exc:
        code = exc.code.upper()
    except Exception:  # never log the exception text: it may quote file content
        code = "INGEST_FAILED"
        log.error("ingest op=%s status=error ms=%d", op, _ms(started))
    _write_job(table, job_id, outcome_status, version, counts, code, deps)
    table.put(pk, sk, {"jobId": job_id, "state": "done"})
    log.info("ingest op=%s status=%s counts=%s ms=%d", op, outcome_status, counts, _ms(started))
    return {"status": outcome_status, "jobId": job_id, "dataVersion": version, "errorCode": code}


def _write_job(table: DynamoTable, job_id: str, status: str, version: str | None, counts: dict | None,
               code: str | None, deps: Deps) -> None:
    import json

    item: dict[str, Any] = {"status": "complete" if status in ("complete", "duplicate_file") else status,
                            "stage": "done", "createdAt": deps.clock().isoformat()}
    if version:
        item["dataVersion"] = version
    if counts is not None:
        item["counts"] = json.dumps(counts)
    if code:
        item["errorCode"] = code
    table.put(table.pk("JOBS"), f"JOB#{job_id}", item)


def _ms(started: float) -> int:
    return int((time.monotonic() - started) * 1000)
