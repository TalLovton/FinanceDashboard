"""Cold-start wiring for the Lambda handlers (boto3 lives here and in the adapters, never in the domain).

Mock mode stays the default (CLAUDE.md, MOCK_MODE=true): sources, coverage and the as-of date come from the synthetic
fixture manifest. With MOCK_MODE=false they come from the table (Source items, `SourceCatalog`), the as-of date is today
in Asia/Jerusalem, and the cold start fails closed if fixtures are present in the package or no source is defined. Clients are created lazily from the Lambda role's environment; nothing is read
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
from services.adapters.dynamo_table import DynamoTable
from services.config import ConfigError, LambdaConfig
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


SOURCES_PK = "SOURCES"  # H#<h>#SOURCES / SRC#<id>: kind, name, currency, coverageStart, coverageEnd


def read_catalog(table: DynamoTable) -> tuple[dict[str, Source], dict[str, tuple[date, date]]]:
    """Sources and declared coverage from the table (real-data mode). Query only."""
    sources: dict[str, Source] = {}
    coverage: dict[str, tuple[date, date]] = {}
    for item in table.query(table.pk(SOURCES_PK), prefix="SRC#"):
        sid = item["sk"].removeprefix("SRC#")
        sources[sid] = Source(sid, SourceKind(item["kind"]), item["name"], item.get("currency", "ILS"))
        coverage[sid] = (date.fromisoformat(item["coverageStart"]), date.fromisoformat(item["coverageEnd"]))
    return sources, coverage


def build_deps(cfg: LambdaConfig, ddb: Any) -> Deps:
    repo, projection = DynamoRepository(ddb, cfg.table_name), ProjectionStore(ddb, cfg.table_name)
    if cfg.mock_mode:
        sources, coverage, as_of = mock_sources()
        return Deps(repo, sources, coverage, lambda: as_of, lambda: datetime.now(UTC), projection, demo=True)
    if FIXTURES.exists():  # prod zips are packaged without fixtures (scripts/package_lambdas.sh --no-fixtures)
        raise ConfigError("MOCK_MODE=false but synthetic fixtures are present in the package")
    sources, coverage = read_catalog(DynamoTable(ddb, cfg.table_name))
    if not sources:
        raise ConfigError("MOCK_MODE=false but no source is defined in the table")
    return Deps(repo, sources, coverage, lambda: datetime.now(TZ).date(), lambda: datetime.now(UTC), projection,
                demo=False)


def now_epoch() -> int:
    return int(time.time())
