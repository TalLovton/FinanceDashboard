"""Request/response models. Money is integer agorot, bounded to what JSON can carry exactly."""
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StrictInt

from services.domain.money import MAX_AGOROT

Agorot = Annotated[StrictInt, Field(ge=-MAX_AGOROT, le=MAX_AGOROT)]
NonNegAgorot = Annotated[StrictInt, Field(ge=0, le=MAX_AGOROT)]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class TransactionOut(BaseModel):
    id: str
    sourceId: str
    date: str
    kind: str
    merchant: str
    category: str
    categoryOrigin: str
    amountAgorot: Agorot
    currency: str
    status: str
    cycle: str | None
    revision: int
    duplicateCandidate: bool


class TransactionPage(BaseModel):
    items: list[TransactionOut]
    nextCursor: str | None


class TransactionPatch(_Strict):
    categoryOverride: str | None = None
    reviewDecision: str | None = None


class PlanIn(_Strict):
    plannedIncomeAgorot: NonNegAgorot
    savingsTargetAgorot: NonNegAgorot
    allowDeficit: bool = False


class PlanOut(BaseModel):
    effectiveMonth: str
    plannedIncomeAgorot: NonNegAgorot
    savingsTargetAgorot: NonNegAgorot
    allowDeficit: bool
    planVersion: str


class ImportCreated(BaseModel):
    importId: str
    sourceId: str
    sizeBytes: int


class UploadIn(_Strict):
    sourceId: str
    sha256: Annotated[str, Field(pattern=r"^[0-9a-f]{64}$")]
    sizeBytes: Annotated[StrictInt, Field(gt=0)]
    contentType: str


class PresignedPost(BaseModel):
    url: str
    fields: dict[str, str]
    maxBytes: int
    expiresInSeconds: int


class UploadCreated(BaseModel):
    importId: str
    sourceId: str
    sizeBytes: int
    upload: PresignedPost


class PreviewRow(BaseModel):
    rowNumber: int
    date: str
    kind: str
    merchant: str
    category: str | None
    amountAgorot: Agorot
    status: str


class PreviewError(BaseModel):
    rowNumber: int
    field: str
    code: str
    message: str


class PreviewCoverage(BaseModel):
    start: str
    end: str


class PreviewOut(BaseModel):
    importId: str
    sourceId: str
    previewVersion: str
    rowCount: int
    validRowCount: int
    totalDebitAgorot: NonNegAgorot
    totalCreditAgorot: NonNegAgorot
    coverage: PreviewCoverage | None
    sample: list[PreviewRow]
    errors: list[PreviewError]


class CommitIn(_Strict):
    previewVersion: str = Field(min_length=1, max_length=64)
    allowPartial: bool = False


class CommitAccepted(BaseModel):
    jobId: str
    status: str


class JobCounts(BaseModel):
    new: int
    updated: int
    unchanged: int
    rejected: int
    pendingReview: int


class JobOut(BaseModel):
    jobId: str
    status: str  # queued | running | needs_review | complete | failed
    stage: str
    dataVersion: str | None
    counts: JobCounts | None
    errorCode: str | None


class ErrorBody(BaseModel):
    code: str
    message: str
    traceId: str


class ErrorEnvelope(BaseModel):
    error: ErrorBody
