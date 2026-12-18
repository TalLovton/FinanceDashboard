"""OwnerStorePort on the single DynamoDB table plus a private object store for staged uploads."""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from services.adapters.dynamo_table import DynamoTable
from services.adapters.object_store import ObjectStore
from services.domain.ports import HOUSEHOLD_ID
from services.owner.store import IdempotentRecord, JobRecord

STAGING_PREFIX = "staging/"  # Owner uploads; the Ingest trigger listens to a different prefix ("inbox/")
STAGED_TTL_SECONDS = 24 * 3600  # D9: a one-day safety copy at most


class DynamoOwnerStore:
    def __init__(self, client: Any, table_name: str, objects: ObjectStore, household: str = HOUSEHOLD_ID) -> None:
        self._t = DynamoTable(client, table_name, household)
        self._objects = objects

    # idempotency ---------------------------------------------------------------------------------------------
    def get_idempotent(self, key: str, now: int) -> IdempotentRecord | None:
        item = self._t.get(self._t.pk("IDEM"), f"KEY#{key}")
        if item is None or item["expiresAt"] < now:  # TTL deletion is lazy, so expiry is checked here too
            return None
        return IdempotentRecord(item["requestHash"], item["status"], _loads(item["response"]))

    def put_idempotent(self, key: str, request_hash: str, status: int, response: dict, expires_at: int) -> None:
        import json

        self._t.put(self._t.pk("IDEM"), f"KEY#{key}", {"requestHash": request_hash, "status": status,
                                                       "response": json.dumps(response), "expiresAt": expires_at})

    # staged uploads ------------------------------------------------------------------------------------------
    def stage(self, source_id: str, ext: str, data: bytes, now: datetime) -> str:
        import_id = str(uuid.uuid4())
        self._objects.put(f"{STAGING_PREFIX}{import_id}.bin", data)
        self._t.put(self._t.pk("STAGED"), f"UP#{import_id}", {
            "sourceId": source_id, "ext": ext, "size": len(data), "createdAt": now.isoformat(),
            "expiresAt": int(now.timestamp()) + STAGED_TTL_SECONDS})
        return import_id

    def _key(self, import_id: str, meta: dict | None) -> str:
        # presigned uploads record their own key (inbox/<household>/<id>); multipart staging uses staging/
        return (meta or {}).get("key") or f"{STAGING_PREFIX}{import_id}.bin"

    def staged(self, import_id: str) -> tuple[str, str, bytes] | None:
        meta = self._t.get(self._t.pk("STAGED"), f"UP#{import_id}")
        data = self._objects.get(self._key(import_id, meta)) if meta else None
        return None if meta is None or data is None else (meta["sourceId"], meta["ext"], data)

    def discard(self, import_id: str) -> None:
        meta = self._t.get(self._t.pk("STAGED"), f"UP#{import_id}")
        self._objects.delete(self._key(import_id, meta))
        self._t.delete(self._t.pk("STAGED"), f"UP#{import_id}")

    # jobs ----------------------------------------------------------------------------------------------------
    def create_job(self, now: datetime) -> str:
        job_id = str(uuid.uuid4())
        self._t.put(self._t.pk("JOBS"), f"JOB#{job_id}", {"status": "running", "stage": "commit",
                                                          "createdAt": now.isoformat()})
        return job_id

    def finish_job(self, job_id: str, status: str, data_version: str | None, counts: dict | None,
                   error_code: str | None = None) -> None:
        import json

        item = {"status": status, "stage": "done"}
        if data_version is not None:
            item["dataVersion"] = data_version
        if counts is not None:
            item["counts"] = json.dumps(counts)
        if error_code is not None:
            item["errorCode"] = error_code
        old = self._t.get(self._t.pk("JOBS"), f"JOB#{job_id}") or {}
        self._t.put(self._t.pk("JOBS"), f"JOB#{job_id}", {"createdAt": old.get("createdAt", ""), **item})

    def get_job(self, job_id: str) -> JobRecord | None:
        i = self._t.get(self._t.pk("JOBS"), f"JOB#{job_id}")
        if i is None:
            return None
        return JobRecord(job_id, i["status"], i["stage"], i.get("dataVersion"),
                         _loads(i["counts"]) if "counts" in i else None, i.get("errorCode"))


def _loads(text: str) -> dict:
    import json

    return json.loads(text)
