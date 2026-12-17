"""Stable, tamper-evident cursors for the transaction list. The cursor encodes a sort key, never an offset."""
import base64
import hashlib
import hmac
import json
from datetime import date

from services.owner.errors import ApiError

PAGE_SIZE = 50


def _b64(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).decode().rstrip("=")


def _unb64(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def encode_cursor(secret: bytes, txn_date: date, txn_id: str) -> str:
    payload = _b64(json.dumps([txn_date.isoformat(), txn_id]).encode())
    sig = _b64(hmac.new(secret, payload.encode(), hashlib.sha256).digest()[:16])
    return f"{payload}.{sig}"


def decode_cursor(secret: bytes, cursor: str) -> tuple[date, str]:
    bad = ApiError(422, "INVALID_CURSOR", "The cursor is not valid.")
    try:
        payload, sig = cursor.split(".")
        good = _b64(hmac.new(secret, payload.encode(), hashlib.sha256).digest()[:16])
        if not hmac.compare_digest(good, sig):
            raise bad
        d, i = json.loads(_unb64(payload))
        return date.fromisoformat(d), str(i)
    except ApiError:
        raise
    except Exception as exc:  # malformed base64/json/date
        raise bad from exc
