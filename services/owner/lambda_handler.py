"""Owner API Lambda entry point (Mangum). Config comes from the environment and is validated at cold start.

Identity comes only from the API Gateway JWT authorizer claims, re-checked against the owner allowlist
(`ClaimsPolicy`). No bank secret is read here. Not deployed in v1 (D11): M4b builds the stack.
"""
from __future__ import annotations

from typing import Any

from mangum import Mangum

from services.adapters.cloud_uploads import CloudUploads, S3Presigner
from services.adapters.dynamo_owner_store import DynamoOwnerStore
from services.adapters.dynamo_table import DynamoTable
from services.adapters.object_store import S3ObjectStore
from services.adapters.projection_store import ProjectionStore
from services.config import owner_config
from services.owner.app import create_app
from services.owner.auth import DENY_ALL, ClaimsPolicy
from services.owner.backend import Backend
from services.owner.settings import Settings

_mangum: Mangum | None = None


def build_app(env: dict | None = None, ddb: Any = None, s3: Any = None):
    from services import runtime

    cfg = owner_config(env)
    ddb = ddb or runtime.boto_client("dynamodb")
    s3 = s3 or runtime.boto_client("s3")
    deps = runtime.build_deps(cfg, ddb)
    store = DynamoOwnerStore(ddb, cfg.table_name, S3ObjectStore(s3, cfg.bucket_name))
    settings = Settings(sources=deps.sources, coverage=deps.coverage, as_of=deps.as_of, verifier=DENY_ALL,
                        demo=deps.demo, claims=ClaimsPolicy(cfg.owner_subs, cfg.client_ids, cfg.issuer))
    uploads = CloudUploads(DynamoTable(ddb, cfg.table_name), S3Presigner(s3, cfg.bucket_name))
    return create_app(settings, Backend(deps.repo, store, ProjectionStore(ddb, cfg.table_name), uploads))


def handler(event: dict, context: Any = None) -> dict:
    global _mangum
    if _mangum is None:
        _mangum = Mangum(build_app(), lifespan="off")
    return _mangum(event, context)
