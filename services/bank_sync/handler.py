"""Bank Sync Lambda. Disabled by default (D11): returns BANK_DISABLED before touching config, secrets or the database.

When enabled it only ever uses `FakeBank` (no real provider exists in v1, no bank write capability).
"""
from __future__ import annotations

import logging
import time
import uuid
from typing import Any, Protocol

from services.config import bank_sync_config

log = logging.getLogger("bank_sync")
_REJECTED = {"statusCode": 409, "error": {"code": "BANK_DISABLED"}}


class BankProvider(Protocol):
    def fetch(self) -> list[tuple[str, str, bytes]]:
        """Returns (source id, file name, file bytes) items to feed the normal import pipeline."""


class FakeBank:
    """Serves the synthetic fixture file; stands in for a bank until one is approved by the owner."""

    def fetch(self) -> list[tuple[str, str, bytes]]:
        from services.runtime import FIXTURES

        return [("B1", "bank.csv", (FIXTURES / "bank.csv").read_bytes())]


def handler(event: Any = None, context: Any = None, *, env: dict | None = None, provider: BankProvider | None = None,
            deps: Any = None) -> dict:
    op, started = uuid.uuid4().hex[:12], time.monotonic()
    cfg = bank_sync_config(env)
    if not cfg.bank_sync_enabled:
        log.info("bank_sync op=%s status=disabled ms=%d", op, int((time.monotonic() - started) * 1000))
        return dict(_REJECTED)
    from services.ingest.pipeline import run_import

    if deps is None:
        from services import runtime

        deps = runtime.build_deps(cfg, runtime.boto_client("dynamodb"))
    counts = {"files": 0, "failed": 0}
    for source_id, name, data in (provider or FakeBank()).fetch():
        counts["files"] += 1
        if run_import(deps, source_id, data, name, allow_partial=False).status == "failed":
            counts["failed"] += 1
    log.info("bank_sync op=%s status=ok counts=%s ms=%d", op, counts, int((time.monotonic() - started) * 1000))
    return {"statusCode": 200, "counts": counts}
