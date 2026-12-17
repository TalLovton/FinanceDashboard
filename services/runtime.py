"""Cold-start wiring for the Lambda handlers (boto3 lives here and in the adapters, never in the domain).

Mock mode stays on in v1 (CLAUDE.md): sources, coverage and the as-of date come from the synthetic fixture manifest
until the owner defines real sources. Clients are created lazily from the Lambda role's environment; nothing is read
from disk or the network at import time.
"""
from __future__ import annotations

import json
import time
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from services.adapters.dynamo_repo import DynamoRepository
from services.adapters.projection_store import ProjectionStore
from services.config import LambdaConfig
from services.domain.models import Source, SourceKind
from services.ingest.pipeline import Deps

FIXTURES = Path(__file__).resolve().parents[1] / "fixtures"  # synthetic mock data shipped in the zip (mock mode)

TZ = ZoneInfo("Asia/Jerusalem")


def boto_client(service: str) -> Any:
    import boto3  # local import: keeps import of this module free of AWS setup

    return boto3.client(service)


def mock_sources() -> tuple[dict[str, Source], dict[str, tuple[date, date]], date]:
    m = json.loads((FIXTURES / "manifest.json").read_text(encoding="utf-8"))
    cov = tuple(date.fromisoformat(d) for d in m["coverage"])
    sources = {sid: Source(sid, SourceKind.CHECKING if name.startswith("bank") else SourceKind.CARD, name, "ILS")
               for sid, name in m["sources"].items()}
    return sources, {sid: cov for sid in sources}, date.fromisoformat(m["asOf"])


def build_deps(cfg: LambdaConfig, ddb: Any) -> Deps:
    sources, coverage, as_of = mock_sources()
    return Deps(DynamoRepository(ddb, cfg.table_name), sources, coverage, lambda: as_of,
                lambda: datetime.now(UTC), ProjectionStore(ddb, cfg.table_name), demo=True)


def now_epoch() -> int:
    return int(time.time())
