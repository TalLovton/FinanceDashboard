"""Ingest Lambda: S3 ObjectCreated (inbox/<household>/<importId>) -> PREVIEW ONLY -> job `needs_review`.

The owner uploaded with a presigned POST; the table holds what was announced (source, size, sha256). This handler checks
the object against it and builds the preview; it never commits. Commit is the owner's explicit step
(`POST /v1/imports/{id}/commit`), which keeps "preview, then explicit confirm" (02-Engineering) in cloud mode.

Idempotent on (key, etag): a re-delivered event is a no-op once the first delivery finished. A bad file fails its job and
leaves the ledger and CURRENT untouched. Logs: operation id, timing, counts and status only (never names or values).
"""
from __future__ import annotations

import hashlib
import logging
import re
import time
import urllib.parse
import uuid
from typing import Any

from services.adapters.cloud_uploads import INBOX_PREFIX
from services.adapters.dynamo_table import DynamoTable
from services.adapters.object_store import S3ObjectStore
from services.config import ingest_config
from services.domain.errors import FileImportError
from services.imports.preview import build_preview
from services.ingest.pipeline import Deps

log = logging.getLogger("ingest")
INBOX = INBOX_PREFIX
_ID = re.compile(r"^[0-9a-f-]{36}$")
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


def _check(key: str, deps: Deps, table: DynamoTable, objects: Any) -> tuple[str | None, int]:
    """Returns (error code or None, previewed row count)."""
    parts = key.split("/")
    if (not key.startswith(INBOX) or len(parts) != 3 or parts[1] != table.household or not _ID.match(parts[2])):
        return "BAD_KEY", 0
    meta = table.get(table.pk("STAGED"), f"UP#{parts[2]}")
    if meta is None or meta.get("key") != key:
        return "UNKNOWN_UPLOAD", 0
    source = deps.sources.get(meta["sourceId"])
    if source is None:
        return "UNKNOWN_SOURCE", 0
    data = objects.get(key)
    if data is None:
        return "OBJECT_MISSING", 0
    if len(data) != meta["size"] or hashlib.sha256(data).hexdigest() != meta.get("sha256"):
        return "HASH_MISMATCH", 0
    preview = build_preview(source, data, "upload" + meta["ext"])
    return None, preview.row_count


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
    # the job id of an upload is its import id, so the client polls GET /v1/jobs/{importId}
    job_id = key.split("/")[-1] if _ID.match(key.split("/")[-1]) else str(uuid.uuid4())
    table.put(pk, sk, {"jobId": job_id, "state": "running"})
    code: str | None = None
    try:
        code, _rows = _check(key, deps, table, objects)
    except FileImportError as exc:
        code = exc.code.upper()
    except Exception:  # never log the exception text: it may quote file content
        code = "INGEST_FAILED"
        log.error("ingest op=%s status=error ms=%d", op, _ms(started))
    status = "failed" if code else "needs_review"
    _write_job(table, job_id, status, code, deps)
    table.put(pk, sk, {"jobId": job_id, "state": "done"})
    log.info("ingest op=%s status=%s ms=%d", op, status, _ms(started))
    return {"status": status, "jobId": job_id, "errorCode": code}


def _write_job(table: DynamoTable, job_id: str, status: str, code: str | None, deps: Deps) -> None:
    item: dict[str, Any] = {"status": status, "stage": "preview", "createdAt": deps.clock().isoformat()}
    if code:
        item["errorCode"] = code
    table.put(table.pk("JOBS"), f"JOB#{job_id}", item)


def _ms(started: float) -> int:
    return int((time.monotonic() - started) * 1000)
