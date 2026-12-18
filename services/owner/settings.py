"""Owner API settings. Built by the caller (tests, demo, env); the app never reads secrets on its own."""
import secrets
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from pathlib import Path

from services.domain.models import Source
from services.owner.auth import ClaimsPolicy, Verifier

DEFAULT_UPLOAD_LIMIT = 5 * 1024 * 1024
DEFAULT_IDEMPOTENCY_TTL_SECONDS = 24 * 3600


def _utc_now() -> datetime:
    return datetime.now(UTC)


def new_trace_id() -> str:
    return secrets.token_hex(8)


@dataclass
class Settings:
    sources: Mapping[str, Source]
    coverage: Mapping[str, tuple[date, date]]
    as_of: Callable[[], date]
    verifier: Verifier
    db_path: Path | None = None  # None = in-memory SQLite
    staging_dir: Path | None = None  # None = a fresh temp dir on first upload (stand-in for private S3)
    cursor_secret: bytes = field(default_factory=lambda: secrets.token_bytes(32))
    trace_id: Callable[[], str] = new_trace_id  # injectable so tests can pin it
    upload_limit_bytes: int = DEFAULT_UPLOAD_LIMIT
    idempotency_ttl_seconds: int = DEFAULT_IDEMPOTENCY_TTL_SECONDS
    clock: Callable[[], datetime] = _utc_now
    seed: bool = False
    demo: bool = False
    claims: ClaimsPolicy | None = None  # Lambda: identity from the API Gateway JWT authorizer claims
