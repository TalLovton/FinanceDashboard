/**
 * Typed wrappers over the Owner API (one function per endpoint). Responses are checked for their key fields at this
 * boundary before the rest of the app trusts them. Nothing here logs request or response content.
 */
import type { CommitAccepted, Dashboard, ImportCreated, Job, PlanIn, PlanOut, Preview, Transaction, TransactionPage, UploadCreated } from "@/models";
import { ApiError, createHttpClient, type HttpClient } from "./http";

export class ShapeError extends Error {
  constructor(what: string) {
    super(`Unexpected response shape: ${what}`);
    this.name = "ShapeError";
  }
}

function expectKeys<T>(value: unknown, keys: readonly string[], what: string): T {
  if (typeof value !== "object" || value === null) throw new ShapeError(what);
  for (const k of keys) if (!(k in value)) throw new ShapeError(`${what}.${k}`);
  return value as T; // the listed keys are present; the generated type describes the rest
}

export interface DashboardQuery {
  month?: string;
  sourceId?: string;
  version?: string;
  /** Show only the latest 3, 6 or 12 trend months (the server trims; nothing else changes). */
  months?: 3 | 6 | 12;
}

export interface TransactionQuery {
  from?: string;
  to?: string;
  category?: string;
  sourceId?: string;
  cursor?: string;
}

export interface Signal {
  signal?: AbortSignal;
}

export function createEndpoints(http: HttpClient) {
  return {
    async dashboard(q: DashboardQuery, o: Signal = {}): Promise<Dashboard> {
      const v = await http.request<unknown>("/v1/dashboard", { query: { ...q }, signal: o.signal });
      return expectKeys<Dashboard>(v, ["dataVersion", "month", "kpis", "plan", "categoryBreakdown", "warnings", "topExpenses", "trend", "sources", "coverage", "scope"], "dashboard");
    },
    async transactions(q: TransactionQuery, o: Signal = {}): Promise<TransactionPage> {
      const v = await http.request<unknown>("/v1/transactions", { query: { ...q }, signal: o.signal });
      return expectKeys<TransactionPage>(v, ["items"], "transactions");
    },
    async patchCategory(id: string, revision: number, category: string, o: Signal = {}): Promise<Transaction> {
      const v = await http.request<unknown>(`/v1/transactions/${encodeURIComponent(id)}`, {
        method: "PATCH", ifMatch: revision, body: { categoryOverride: category }, signal: o.signal,
      });
      return expectKeys<Transaction>(v, ["id", "revision", "category"], "transaction");
    },
    async reviewDuplicate(id: string, revision: number, decision: string): Promise<Transaction> {
      return http.request<Transaction>(`/v1/transactions/${encodeURIComponent(id)}`, {
        method: "PATCH", ifMatch: revision, body: { reviewDecision: decision },
      });
    },
    /** The plan in force for a month with its version, or null when none applies yet (404 PLAN_NOT_SET). */
    async getPlan(month: string, o: Signal = {}): Promise<PlanOut | null> {
      try {
        const v = await http.request<unknown>(`/v1/plan/${month}`, { signal: o.signal });
        return expectKeys<PlanOut>(v, ["effectiveMonth", "planVersion"], "plan");
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      }
    },
    /** `planVersion` (from getPlan) makes the server refuse the write with 409 if someone else changed the plan. */
    async putPlan(month: string, body: PlanIn, idempotencyKey: string, planVersion?: string): Promise<PlanOut> {
      const v = await http.request<unknown>(`/v1/plan/${month}`, { method: "PUT", body, idempotencyKey, ifMatch: planVersion });
      return expectKeys<PlanOut>(v, ["effectiveMonth", "plannedIncomeAgorot", "savingsTargetAgorot"], "plan");
    },
    /** The CSV export (UTF-8 with BOM). `sourceId` exports one source, which is also the restore unit. */
    async exportCsv(q: { sourceId?: string; from?: string; to?: string } = {}): Promise<Blob> {
      return http.requestBlob("/v1/export", { query: { format: "csv", ...q } });
    },
    async createImport(sourceId: string, file: File, o: Signal = {}): Promise<ImportCreated> {
      const form = new FormData();
      form.set("sourceId", sourceId);
      form.set("file", file);
      const v = await http.request<unknown>("/v1/imports", { method: "POST", formData: form, signal: o.signal });
      return expectKeys<ImportCreated>(v, ["importId"], "import");
    },
    /** Cloud mode: announce the file and get a presigned POST. Local mode answers 409 PRESIGNED_UPLOAD_UNAVAILABLE. */
    async createUpload(body: { sourceId: string; sha256: string; sizeBytes: number; contentType: string }, o: Signal = {}): Promise<UploadCreated> {
      const v = await http.request<unknown>("/v1/imports/uploads", { method: "POST", body, signal: o.signal });
      return expectKeys<UploadCreated>(v, ["importId", "upload"], "upload");
    },
    async previewImport(importId: string, o: Signal = {}): Promise<Preview> {
      const v = await http.request<unknown>(`/v1/imports/${encodeURIComponent(importId)}/preview`, { method: "POST", signal: o.signal });
      return expectKeys<Preview>(v, ["importId", "previewVersion", "sample", "errors", "totalDebitAgorot", "totalCreditAgorot"], "preview");
    },
    async commitImport(importId: string, previewVersion: string, allowPartial: boolean, idempotencyKey: string): Promise<CommitAccepted> {
      const v = await http.request<unknown>(`/v1/imports/${encodeURIComponent(importId)}/commit`, {
        method: "POST", body: { previewVersion, allowPartial }, idempotencyKey,
      });
      return expectKeys<CommitAccepted>(v, ["jobId", "status"], "commit");
    },
    async job(id: string, o: Signal = {}): Promise<Job> {
      const v = await http.request<unknown>(`/v1/jobs/${encodeURIComponent(id)}`, { signal: o.signal });
      return expectKeys<Job>(v, ["jobId", "status"], "job");
    },
    async sync(): Promise<unknown> {
      return http.request<unknown>("/v1/sync", { method: "POST" });
    },
  };
}

export type Endpoints = ReturnType<typeof createEndpoints>;

/** The app-wide instance. Tests stub the global `fetch`. */
export const api: Endpoints = createEndpoints(createHttpClient());
