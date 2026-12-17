"""Idempotency-Key handling for write routes: same key + same request replays; same key + other request is a conflict."""
import hashlib
import json
from collections.abc import Callable

from fastapi.responses import JSONResponse

from services.owner.errors import ApiError
from services.owner.settings import Settings
from services.owner.store import OwnerStorePort


def require_key(key: str | None) -> str:
    if not key or len(key) > 128:
        raise ApiError(400, "IDEMPOTENCY_KEY_REQUIRED", "A valid Idempotency-Key header is required.")
    return key


def run_idempotent(store: OwnerStorePort, settings: Settings, key: str, method: str, path: str, body: dict,
                   handler: Callable[[], tuple[int, dict]]) -> JSONResponse:
    request_hash = hashlib.sha256(json.dumps([method, path, body], sort_keys=True).encode()).hexdigest()
    now = int(settings.clock().timestamp())
    record = store.get_idempotent(key, now)
    if record is not None:
        if record.request_hash != request_hash:
            raise ApiError(409, "IDEMPOTENCY_MISMATCH", "This Idempotency-Key was used for a different request.")
        return JSONResponse(record.response, status_code=record.status)
    status, payload = handler()
    store.put_idempotent(key, request_hash, status, payload, now + settings.idempotency_ttl_seconds)
    return JSONResponse(payload, status_code=status)
