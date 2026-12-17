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


def owner_config(env: Mapping[str, str] | None = None) -> LambdaConfig:
    env = os.environ if env is None else env
    return LambdaConfig(_required(env, "TABLE_NAME"), _required(env, "BUCKET_NAME"),
                        owner_subs=_csv(env, "OWNER_SUBS"), client_ids=_csv(env, "COGNITO_CLIENT_IDS"),
                        issuer=env.get("COGNITO_ISSUER") or None)


def ingest_config(env: Mapping[str, str] | None = None) -> LambdaConfig:
    env = os.environ if env is None else env
    return LambdaConfig(_required(env, "TABLE_NAME"), _required(env, "BUCKET_NAME"))


def bank_sync_config(env: Mapping[str, str] | None = None) -> LambdaConfig:
    env = os.environ if env is None else env
    enabled = _flag(env, "BANK_SYNC_ENABLED")
    if not enabled:  # disabled = nothing else is required or read
        return LambdaConfig("", "", bank_sync_enabled=False)
    return LambdaConfig(_required(env, "TABLE_NAME"), _required(env, "BUCKET_NAME"), bank_sync_enabled=True,
                        bank_secret_name=_required(env, "BANK_SECRET_NAME"))
