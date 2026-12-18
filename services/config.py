"""Lambda configuration: environment variables only, validated at cold start.

Errors name the missing or malformed variable, never a value. Secrets are not read here (the bank secret is only read by
the Bank Sync handler when it is enabled).
"""
from __future__ import annotations

import os
from collections.abc import Mapping
from dataclasses import dataclass


class ConfigError(RuntimeError):
    pass


# Deploy-time placeholder of the OwnerSubs stack parameter (infra/lib/app-stack.ts): it matches no user, so the Owner
# API answers 403 until the owner's Cognito sub is set. Real-data mode refuses to start with it.
OWNER_SUBS_PLACEHOLDER = "unset-until-owner-user-exists"


def _required(env: Mapping[str, str], name: str) -> str:
    value = env.get(name, "").strip()
    if not value:
        raise ConfigError(f"missing environment variable {name}")
    return value


def _csv(env: Mapping[str, str], name: str) -> frozenset[str]:
    items = frozenset(p.strip() for p in _required(env, name).split(",") if p.strip())
    if not items:
        raise ConfigError(f"environment variable {name} has no entries")
    return items


def _flag(env: Mapping[str, str], name: str) -> bool:
    raw = env.get(name, "false").strip().lower()
    if raw not in ("true", "false", "1", "0"):
        raise ConfigError(f"environment variable {name} must be true or false")
    return raw in ("true", "1")


@dataclass(frozen=True, slots=True)
class LambdaConfig:
    table_name: str
    bucket_name: str
    owner_subs: frozenset[str] = frozenset()
    client_ids: frozenset[str] = frozenset()
    issuer: str | None = None
    bank_sync_enabled: bool = False
    bank_secret_name: str | None = None
    mock_mode: bool = True  # MOCK_MODE (default true): fixture wiring; false: real-data path, fail-closed checks apply


def _mock_mode(env: Mapping[str, str]) -> bool:
    """MOCK_MODE defaults to true. With false, the real-data path is used and no fixture may be configured."""
    mock = _flag(env, "MOCK_MODE") if "MOCK_MODE" in env else True
    if not mock and env.get("FIXTURES_DIR", "").strip():
        raise ConfigError("MOCK_MODE=false but a fixture path is configured (FIXTURES_DIR)")
    return mock


def owner_config(env: Mapping[str, str] | None = None) -> LambdaConfig:
    env = os.environ if env is None else env
    table, bucket = _required(env, "TABLE_NAME"), _required(env, "BUCKET_NAME")
    mock = _mock_mode(env)
    subs = _csv(env, "OWNER_SUBS")
    if not mock and OWNER_SUBS_PLACEHOLDER in subs:
        raise ConfigError("MOCK_MODE=false requires a real OWNER_SUBS allowlist")
    return LambdaConfig(table, bucket,
                        owner_subs=subs, client_ids=_csv(env, "COGNITO_CLIENT_IDS"),
                        issuer=env.get("COGNITO_ISSUER") or None, mock_mode=mock)


def ingest_config(env: Mapping[str, str] | None = None) -> LambdaConfig:
    env = os.environ if env is None else env
    return LambdaConfig(_required(env, "TABLE_NAME"), _required(env, "BUCKET_NAME"), mock_mode=_mock_mode(env))


def bank_sync_config(env: Mapping[str, str] | None = None) -> LambdaConfig:
    env = os.environ if env is None else env
    enabled = _flag(env, "BANK_SYNC_ENABLED")
    if not enabled:  # disabled = nothing else is required or read
        return LambdaConfig("", "", bank_sync_enabled=False)
    return LambdaConfig(_required(env, "TABLE_NAME"), _required(env, "BUCKET_NAME"), bank_sync_enabled=True,
                        bank_secret_name=_required(env, "BANK_SECRET_NAME"), mock_mode=_mock_mode(env))
