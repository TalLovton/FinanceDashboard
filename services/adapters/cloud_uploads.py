"""Cloud upload path: the browser uploads straight to private S3 with a short-lived presigned POST (no bytes through
API Gateway, which cannot carry the 10 MB import limit). The API only records what it expects and hands out the form.

Key: `inbox/<household>/<importId>`. The POST policy pins the exact key, the content type, server-side encryption and the
exact declared size (content-length-range min = max = size), and expires in at most 5 minutes. The household comes from
the server, never from the client.
"""
from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from services.adapters.dynamo_table import DynamoTable
from services.domain.ports import HOUSEHOLD_ID

INBOX_PREFIX = "inbox/"
MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 02-Engineering: files up to 10 MB
MAX_EXPIRES_SECONDS = 300
STAGED_TTL_SECONDS = 24 * 3600  # D9: the staged record and file live one day at most
CONTENT_TYPES = {"text/csv": ".csv",
                 "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx"}


@dataclass(frozen=True, slots=True)
class PresignedUpload:
    url: str
    fields: dict[str, str]
    max_bytes: int
    expires_in: int


def upload_key(household: str, import_id: str) -> str:
    return f"{INBOX_PREFIX}{household}/{import_id}"


class S3Presigner:
    def __init__(self, client: Any, bucket: str, expires_in: int = MAX_EXPIRES_SECONDS) -> None:
        if not 0 < expires_in <= MAX_EXPIRES_SECONDS:
            raise ValueError("presign expiry must be 1 to 300 seconds")
        self._c, self._bucket, self._expires = client, bucket, expires_in

    def create(self, key: str, content_type: str, size: int) -> PresignedUpload:
        if content_type not in CONTENT_TYPES:
            raise ValueError("unsupported content type")
        if not 0 < size <= MAX_UPLOAD_BYTES:
            raise ValueError("size out of range")
        sse = {"x-amz-server-side-encryption": "AES256"}
        post = self._c.generate_presigned_post(
            Bucket=self._bucket, Key=key,
            Fields={"Content-Type": content_type, **sse},
            Conditions=[{"Content-Type": content_type}, sse, ["content-length-range", size, size]],
            ExpiresIn=self._expires)
        return PresignedUpload(post["url"], dict(post["fields"]), size, self._expires)


class CloudUploads:
    """Records the expected upload (table item the Ingest handler and the Owner API read) and presigns it."""

    def __init__(self, table: DynamoTable, presigner: S3Presigner) -> None:
        self._t, self._p = table, presigner

    def begin(self, source_id: str, content_type: str, size: int, sha256: str,
              now: datetime) -> tuple[str, PresignedUpload]:
        import_id = str(uuid.uuid4())
        key = upload_key(self._t.household, import_id)
        upload = self._p.create(key, content_type, size)  # validates type and size before anything is recorded
        self._t.put(self._t.pk("STAGED"), f"UP#{import_id}", {
            "sourceId": source_id, "ext": CONTENT_TYPES[content_type], "size": size, "sha256": sha256, "key": key,
            "createdAt": now.isoformat(), "expiresAt": int(now.timestamp()) + STAGED_TTL_SECONDS})
        return import_id, upload
