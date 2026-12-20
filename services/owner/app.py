"""Owner API: a thin HTTP adapter over the domain. No business logic, no money math, no SQL in routes (D12)."""
import json
import logging
import os
import re
import time
from dataclasses import replace
from datetime import date
from pathlib import Path
from typing import Annotated

from fastapi import Depends, FastAPI, File, Form, Header, Query, Request, UploadFile
from fastapi import Path as PathParam
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from services.adapters.cloud_uploads import CONTENT_TYPES, MAX_UPLOAD_BYTES
from services.adapters.projection_store import ALL
from services.domain import plan as plan_mod
from services.domain.categorize import Category, apply_manual_override
from services.domain.errors import FileImportError, PlanError
from services.domain.export import EXPORT_MAX_ROWS, csv_lines, select_rows
from services.domain.models import SourceKind
from services.domain.periods import month_key
from services.domain.snapshot import SnapshotFilters, build_snapshot
from services.imports.preview import build_preview
from services.owner import schemas as sc
from services.owner.auth import FakeVerifier, Owner, current_owner_factory
from services.owner.backend import Backend, sqlite_backend
from services.owner.errors import ApiError, error_response, http_code
from services.owner.idempotency import require_key, run_idempotent
from services.owner.paging import PAGE_SIZE, decode_cursor, encode_cursor
from services.owner.settings import Settings
from services.ingest.pipeline import Deps, commit_preview, publish_projection

access_log = logging.getLogger("owner.access")
ROOT = Path(__file__).resolve().parents[2]
_SNAPSHOT_SCHEMA = json.loads((ROOT / "docs" / "contracts" / "dashboard-snapshot.schema.json").read_text("utf-8"))
_SNAPSHOT_SCHEMA = {k: v for k, v in _SNAPSHOT_SCHEMA.items() if k not in ("$schema", "$id")}
MONTH_RE = r"^\d{4}-(0[1-9]|1[0-2])$"
ALLOWED_EXT = {".csv", ".xlsx"}
TREND_MONTHS = {3, 6, 12}
PLAN_VERSION_RE = re.compile(r'"?([0-9a-f]{16})"?')

_ERR = {"model": sc.ErrorEnvelope}
ERRORS = {400: _ERR, 401: _ERR, 404: _ERR, 409: _ERR, 412: _ERR, 413: _ERR, 422: _ERR, 501: _ERR}


def _only(*codes: int) -> dict:
    return {c: ERRORS[c] for c in codes}


def create_app(settings: Settings, backend: Backend | None = None) -> FastAPI:
    backend = backend or sqlite_backend(settings)
    repo, store, projection = backend.repo, backend.store, backend.projection

    app = FastAPI(title="Household Finance Owner API", version="1.0.0", docs_url=None, redoc_url=None,
                  openapi_url=None)
    app.state.settings, app.state.repo, app.state.store, app.state.backend = settings, repo, store, backend
    owner_dep = current_owner_factory(lambda request: request.app.state.settings.verifier,
                                      lambda request: request.app.state.settings.claims)
    OwnerDep = Annotated[Owner, Depends(owner_dep)]

    # ---- cross-cutting -------------------------------------------------------------------------------
    @app.middleware("http")
    async def trace_and_log(request: Request, call_next):
        request.state.trace_id = settings.trace_id()
        request.state.counts = {}
        started = time.perf_counter()
        try:
            response = await call_next(request)
        except Exception as exc:  # never echo exception text: it can carry request content
            access_log.error("trace=%s unhandled=%s", request.state.trace_id, type(exc).__name__)
            response = error_response(request, 500, "INTERNAL_ERROR", "Unexpected server error.")
        response.headers["X-Trace-Id"] = request.state.trace_id
        route = getattr(request.scope.get("route"), "path", "unmatched")
        counts = " ".join(f"{k}={v}" for k, v in request.state.counts.items())
        access_log.info("trace=%s route=%s status=%d duration_ms=%d %s", request.state.trace_id, route,
                        response.status_code, (time.perf_counter() - started) * 1000, counts)
        return response

    @app.exception_handler(ApiError)
    async def _api_error(request: Request, exc: ApiError):
        return error_response(request, exc.status, exc.code, exc.message)

    @app.exception_handler(RequestValidationError)
    async def _validation(request: Request, exc: RequestValidationError):
        # field names only: never echo submitted values
        fields = sorted({".".join(str(p) for p in e["loc"][1:]) or str(e["loc"][0]) for e in exc.errors()})
        return error_response(request, 422, "VALIDATION_ERROR", "Invalid request: " + ", ".join(fields))

    @app.exception_handler(StarletteHTTPException)
    async def _http(request: Request, exc: StarletteHTTPException):
        return error_response(request, exc.status_code, http_code(exc.status_code), "Request failed.")

    @app.exception_handler(FileImportError)
    async def _file_error(request: Request, exc: FileImportError):
        return error_response(request, 422, exc.code.upper(), exc.message_en)

    # ---- helpers (translation only) ------------------------------------------------------------------
    def snapshot(month: str, source_id: str | None = None) -> dict:
        return build_snapshot(repo, settings.as_of(), month, SnapshotFilters(source_id), sources=settings.sources,
                              coverage=settings.coverage, demo=settings.demo)

    def served_snapshot(month: str, source_id: str | None) -> dict:
        """Cloud: the page of the CURRENT projection version (never a mix). Local, or nothing published yet: built on demand."""
        if projection is None or projection.current_version() is None:
            return snapshot(month, source_id)
        page = projection.read(month, source_id or ALL)
        if page is None:
            raise ApiError(404, "MONTH_NOT_AVAILABLE", "No data is published for this month.")
        return page

    def pipeline_deps() -> Deps:
        return Deps(repo, settings.sources, settings.coverage, settings.as_of, settings.clock, projection, settings.demo)

    def txn_out(t) -> sc.TransactionOut:
        return sc.TransactionOut(
            id=t.id, sourceId=t.source_id, date=t.txn_date.isoformat(), kind=t.kind.value, merchant=t.merchant_alias,
            category=t.category, categoryOrigin=t.category_origin, amountAgorot=t.amount_agorot, currency=t.currency,
            status=t.status.value, cycle=t.cycle, revision=t.revision, duplicateCandidate=t.duplicate_candidate)

    def staged_preview(import_id: str):
        staged = store.staged(import_id)
        if staged is None:
            raise ApiError(404, "IMPORT_NOT_FOUND", "Unknown import.")
        source_id, ext, data = staged
        return build_preview(settings.sources[source_id], data, "upload" + ext)

    # ---- routes --------------------------------------------------------------------------------------
    @app.get("/v1/dashboard", responses={200: {"content": {"application/json": {"schema": _SNAPSHOT_SCHEMA}}},
                                         **_only(401, 409, 422)}, summary="Dashboard snapshot")
    async def get_dashboard(_: OwnerDep, month: Annotated[str | None, Query(pattern=MONTH_RE)] = None,
                            sourceId: str | None = None, cardId: str | None = None, version: str | None = None,
                            months: Annotated[int | None, Query(description="Show only the latest 3, 6 or 12 trend months.")] = None):
        if months is not None and months not in TREND_MONTHS:
            raise ApiError(422, "INVALID_MONTHS", "months must be 3, 6 or 12.")
        if sourceId and cardId and sourceId != cardId:
            raise ApiError(422, "CONFLICTING_FILTERS", "sourceId and cardId must match when both are given.")
        source_id = sourceId or cardId
        if source_id is not None and source_id not in settings.sources:
            raise ApiError(422, "UNKNOWN_SOURCE", "Unknown source.")
        if cardId is not None and settings.sources[cardId].kind != SourceKind.CARD:
            raise ApiError(422, "NOT_A_CARD", "cardId must identify a card source.")
        current = month_key(settings.as_of())
        if month is not None and month > current:
            raise ApiError(422, "FUTURE_MONTH", "The dashboard is not available for a future month.")
        snap = served_snapshot(month or current, source_id)
        if version is not None and version != snap["dataVersion"]:
            raise ApiError(409, "VERSION_MISMATCH", "The data changed since the version you hold.")
        if months is not None:  # display window only: the server already ordered the trend and ended it at `month`
            snap = {**snap, "trend": snap["trend"][-months:]}
        return JSONResponse(snap)

    @app.get("/v1/transactions", response_model=sc.TransactionPage, responses=_only(401, 422),
             summary="List transactions")
    async def list_transactions(request: Request, _: OwnerDep, date_from: Annotated[date | None, Query(alias="from")] = None,
                                to: date | None = None, category: str | None = None, sourceId: str | None = None,
                                cursor: str | None = None):
        if category is not None and category not in {c.value for c in Category}:
            raise ApiError(422, "INVALID_CATEGORY", "Unknown category.")
        rows = [t for t in repo.list_all()
                if (date_from is None or t.txn_date >= date_from) and (to is None or t.txn_date <= to)
                and (category is None or t.category == category) and (sourceId is None or t.source_id == sourceId)]
        rows.sort(key=lambda t: (t.txn_date, t.id), reverse=True)
        if cursor:
            c_date, c_id = decode_cursor(settings.cursor_secret, cursor)
            rows = [t for t in rows if (t.txn_date, t.id) < (c_date, c_id)]
        page = rows[:PAGE_SIZE]
        nxt = encode_cursor(settings.cursor_secret, page[-1].txn_date, page[-1].id) if len(rows) > PAGE_SIZE else None
        request.state.counts["rows"] = len(page)
        return sc.TransactionPage(items=[txn_out(t) for t in page], nextCursor=nxt)

    @app.patch("/v1/transactions/{id}", response_model=sc.TransactionOut, responses=_only(401, 404, 409, 412, 422, 501),
               summary="Edit a transaction")
    async def patch_transaction(id: str, body: sc.TransactionPatch, _: OwnerDep,
                                if_match: Annotated[str | None, Header()] = None):
        if if_match is None:
            raise ApiError(412, "PRECONDITION_REQUIRED", "If-Match with the current revision is required.")
        if (body.categoryOverride is None) == (body.reviewDecision is None):
            raise ApiError(422, "VALIDATION_ERROR", "Send exactly one of categoryOverride or reviewDecision.")
        if body.reviewDecision is not None:
            raise ApiError(501, "NOT_IMPLEMENTED", "Review decisions are not available in v1 local mode.")
        if body.categoryOverride not in {c.value for c in Category}:
            raise ApiError(422, "INVALID_CATEGORY", "Unknown category.")
        txn = repo.get_by_id(id)
        if txn is None:
            raise ApiError(404, "TRANSACTION_NOT_FOUND", "Unknown transaction.")
        if not re.fullmatch(r'"?\d{1,9}"?', if_match.strip()):
            raise ApiError(400, "INVALID_IF_MATCH", "If-Match must be the integer revision.")
        if int(if_match.strip('" ')) != txn.revision:
            raise ApiError(409, "REVISION_MISMATCH", "The transaction changed; reload and retry.")
        with repo.atomic():
            apply_manual_override(repo, id, Category(body.categoryOverride))
            fresh = repo.get_by_id(id)
            repo.update(replace(fresh, revision=fresh.revision + 1))
        return txn_out(repo.get_by_id(id))

    def plan_out(v) -> sc.PlanOut:
        return sc.PlanOut(effectiveMonth=v.effective_month, plannedIncomeAgorot=v.planned_income_agorot,
                          savingsTargetAgorot=v.savings_target_agorot, allowDeficit=v.allow_deficit,
                          planVersion=plan_mod.plan_version(v))

    @app.get("/v1/plan/{month}", response_model=sc.PlanOut, responses=_only(401, 404, 422),
             summary="The plan in force for a month")
    async def get_plan(month: Annotated[str, PathParam(pattern=MONTH_RE)], _: OwnerDep):
        current = repo.plan_for_month(month)
        if current is None:
            raise ApiError(404, "PLAN_NOT_SET", "No plan applies to this month yet.")
        return plan_out(current)

    @app.put("/v1/plan/{month}", response_model=sc.PlanOut, responses=_only(400, 401, 409, 422), summary="Set the plan")
    async def put_plan(month: Annotated[str, PathParam(pattern=MONTH_RE)], body: sc.PlanIn, request: Request,
                       _: OwnerDep, idempotency_key: Annotated[str | None, Header()] = None,
                       if_match: Annotated[str | None, Header()] = None):
        key = require_key(idempotency_key)
        expected = None
        if if_match is not None:
            m = PLAN_VERSION_RE.fullmatch(if_match.strip())
            if m is None:
                raise ApiError(400, "INVALID_IF_MATCH", "If-Match must be the planVersion you read.")
            expected = m.group(1)

        def handler() -> tuple[int, dict]:
            if expected is not None:
                current = repo.plan_for_month(month)
                if current is None or plan_mod.plan_version(current) != expected:
                    raise ApiError(409, "PLAN_VERSION_MISMATCH", "The plan changed; reload and retry.")
            try:
                v = plan_mod.set_plan(repo, month, body.plannedIncomeAgorot, body.savingsTargetAgorot,
                                      body.allowDeficit)
            except PlanError as exc:
                raise ApiError(422, "INVALID_PLAN", str(exc)) from exc
            return 200, plan_out(v).model_dump()

        return run_idempotent(store, settings, key, "PUT", f"/v1/plan/{month}", body.model_dump(), handler)

    @app.get("/v1/export", responses={200: {"description": "CSV file (UTF-8 with BOM)",
                                            "content": {"text/csv": {"schema": {"type": "string"}}}},
                                      **_only(401, 413, 422)}, summary="Export transactions as CSV")
    async def export(request: Request, _: OwnerDep, date_from: Annotated[date | None, Query(alias="from")] = None,
                     to: date | None = None, sourceId: str | None = None, format: str = "csv"):
        if format != "csv":
            raise ApiError(422, "UNSUPPORTED_FORMAT", "Only format=csv is supported.")
        if date_from is not None and to is not None and date_from > to:
            raise ApiError(422, "INVALID_RANGE", "from must not be after to.")
        if sourceId is not None and sourceId not in settings.sources:
            raise ApiError(422, "UNKNOWN_SOURCE", "Unknown source.")
        rows = select_rows(repo.list_all(), date_from=date_from, date_to=to, source_id=sourceId)
        if len(rows) > EXPORT_MAX_ROWS:
            raise ApiError(413, "EXPORT_TOO_LARGE", "Too many rows; choose a shorter range or one source.")
        request.state.counts["rows"] = len(rows)
        name = f"finance-export-{(date_from or date.min).isoformat()}_{(to or date.max).isoformat()}.csv"
        name = name.replace(date.min.isoformat(), "start").replace(date.max.isoformat(), "end")
        return StreamingResponse(csv_lines(rows), media_type="text/csv; charset=utf-8",
                                 headers={"Content-Disposition": f'attachment; filename="{name}"',
                                          "Cache-Control": "no-store"})

    @app.post("/v1/imports/uploads", status_code=201, response_model=sc.UploadCreated,
              responses=_only(401, 409, 413, 422), summary="Start a presigned upload (cloud)")
    async def create_upload(body: sc.UploadIn, _: OwnerDep):
        if backend.uploads is None:
            raise ApiError(409, "PRESIGNED_UPLOAD_UNAVAILABLE", "Presigned upload is not available in this mode.")
        if body.sourceId not in settings.sources:
            raise ApiError(422, "UNKNOWN_SOURCE", "Unknown source.")
        if body.contentType not in CONTENT_TYPES:
            raise ApiError(422, "UNSUPPORTED_TYPE", "Only .csv and .xlsx files are supported.")
        if body.sizeBytes > MAX_UPLOAD_BYTES:
            raise ApiError(413, "FILE_TOO_LARGE", "The file exceeds the size limit.")
        import_id, up = backend.uploads.begin(body.sourceId, body.contentType, body.sizeBytes, body.sha256,
                                              settings.clock())
        return sc.UploadCreated(importId=import_id, sourceId=body.sourceId, sizeBytes=body.sizeBytes,
                                upload=sc.PresignedPost(url=up.url, fields=up.fields, maxBytes=up.max_bytes,
                                                        expiresInSeconds=up.expires_in))

    @app.post("/v1/imports", status_code=201, response_model=sc.ImportCreated, responses=_only(401, 409, 413, 422),
              summary="Upload a file for import")
    async def create_import(_: OwnerDep, sourceId: Annotated[str, Form()], file: Annotated[UploadFile, File()]):
        if backend.uploads is not None:  # cloud: bytes never travel through API Gateway
            raise ApiError(409, "PRESIGNED_UPLOAD_REQUIRED", "Use POST /v1/imports/uploads in this mode.")
        if sourceId not in settings.sources:
            raise ApiError(422, "UNKNOWN_SOURCE", "Unknown source.")
        ext = Path(file.filename or "").suffix.lower()
        if ext == ".xlsm":
            raise ApiError(422, "MACRO_NOT_ALLOWED", "Macro-enabled workbooks are not allowed.")
        if ext not in ALLOWED_EXT:
            raise ApiError(422, "UNSUPPORTED_TYPE", "Only .csv and .xlsx files are supported.")
        data = await file.read(settings.upload_limit_bytes + 1)
        if len(data) > settings.upload_limit_bytes:
            raise ApiError(413, "FILE_TOO_LARGE", "The file exceeds the size limit.")
        import_id = store.stage(sourceId, ext, data, settings.clock())
        return sc.ImportCreated(importId=import_id, sourceId=sourceId, sizeBytes=len(data))

    @app.post("/v1/imports/{id}/preview", response_model=sc.PreviewOut, responses=_only(401, 404, 422),
              summary="Preview an uploaded file")
    async def preview_import(id: str, request: Request, _: OwnerDep):
        p = staged_preview(id)
        request.state.counts["rows"] = p.row_count
        return sc.PreviewOut(
            importId=id, sourceId=p.source_id, previewVersion=p.file_sha256[:16], rowCount=p.row_count,
            validRowCount=len(p.rows), totalDebitAgorot=p.total_debit_agorot, totalCreditAgorot=p.total_credit_agorot,
            coverage=sc.PreviewCoverage(start=p.coverage[0].isoformat(), end=p.coverage[1].isoformat())
            if p.coverage else None,
            sample=[sc.PreviewRow(rowNumber=r.row_number, date=r.txn_date.isoformat(), kind=r.kind.value,
                                  merchant=r.merchant_alias, category=r.source_category,
                                  amountAgorot=r.amount_agorot, status=r.status.value) for r in p.sample],
            errors=[sc.PreviewError(rowNumber=e.row_number, field=e.field, code=e.code, message=e.message_en)
                    for e in p.errors])

    @app.post("/v1/imports/{id}/commit", status_code=202, response_model=sc.CommitAccepted,
              responses=_only(400, 401, 404, 409, 422), summary="Commit a previewed import")
    async def commit(id: str, body: sc.CommitIn, request: Request, _: OwnerDep,
                     idempotency_key: Annotated[str | None, Header()] = None):
        key = require_key(idempotency_key)

        def handler() -> tuple[int, dict]:
            p = staged_preview(id)
            if body.previewVersion != p.file_sha256[:16]:
                raise ApiError(409, "PREVIEW_VERSION_MISMATCH", "The preview is out of date.")
            if p.errors and not body.allowPartial:
                raise ApiError(422, "PARTIAL_NOT_ALLOWED", "The file has row errors; set allowPartial to import the rest.")
            job = store.create_job(settings.clock())
            try:
                result = commit_preview(pipeline_deps(), p)
                version = (publish_projection(pipeline_deps()) if projection and not result.skipped_duplicate_file
                           else snapshot(month_key(settings.as_of()))["dataVersion"])
            except Exception:
                store.finish_job(job, "failed", None, None, "COMMIT_FAILED")
                raise
            counts = {"new": result.new, "updated": result.updated, "unchanged": result.unchanged,
                      "rejected": result.rejected, "pendingReview": result.pending_review}
            status = "needs_review" if result.pending_review else "complete"
            store.finish_job(job, status, version, counts)
            store.discard(id)  # D9: the uploaded file is deleted once the import is decided
            request.state.counts.update(counts)
            return 202, {"jobId": job, "status": status}

        return run_idempotent(store, settings, key, "POST", f"/v1/imports/{id}/commit", body.model_dump(), handler)

    @app.get("/v1/jobs/{id}", response_model=sc.JobOut, responses=_only(401, 404), summary="Job status")
    async def get_job(id: str, _: OwnerDep):
        job = store.get_job(id)
        if job is None:
            raise ApiError(404, "JOB_NOT_FOUND", "Unknown job.")
        return sc.JobOut(jobId=job.id, status=job.status, stage=job.stage, dataVersion=job.data_version,
                         counts=sc.JobCounts(**job.counts) if job.counts else None, errorCode=job.error_code)

    @app.post("/v1/sync", responses=_only(401, 409), summary="Bank sync (disabled in v1)")
    async def sync(_: OwnerDep):
        raise ApiError(409, "BANK_DISABLED", "Bank sync is disabled in v1 (D6).")

    return app



def settings_from_env() -> Settings:
    from services.owner.demo import demo_settings

    db = os.environ.get("OWNER_DB")
    return demo_settings(FakeVerifier.from_env(), db_path=Path(db) if db else None,
                         seed=os.environ.get("OWNER_SEED_DEMO", "") == "1")


_app: FastAPI | None = None


def __getattr__(name: str):
    """`services.owner.app:app` for uvicorn and the OpenAPI export, built on first use. The Lambda imports only
    `create_app`, so a package without fixtures (real-data zips) imports this module without touching them."""
    global _app
    if name == "app":
        if _app is None:
            _app = create_app(settings_from_env())
        return _app
    raise AttributeError(name)
