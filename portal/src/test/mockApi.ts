import { vi } from "vitest";
import type { CommitAccepted, Dashboard, ImportCreated, Job, PlanOut, Preview, Transaction, TransactionPage, UploadCreated } from "@/models";
import { snapshot } from "./fixtures";

/** Typed response bodies: if the contract types change, these stop compiling. Shapes follow the M2 Owner API. */
export interface Bodies {
  "GET /v1/dashboard": Dashboard;
  "GET /v1/transactions": TransactionPage;
  "PATCH /v1/transactions/:id": Transaction;
  "GET /v1/plan/:month": PlanOut;
  "PUT /v1/plan/:month": PlanOut;
  "GET /v1/export": string;
  "POST /v1/imports": ImportCreated;
  "POST /v1/imports/uploads": UploadCreated;
  "POST /v1/imports/:id/preview": Preview;
  "POST /v1/imports/:id/commit": CommitAccepted;
  "GET /v1/jobs/:id": Job;
}

export interface Call {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: Headers;
  body: unknown;
}

export interface Reply {
  status?: number;
  body: unknown;
}

export type Handler = (call: Call) => Reply | Promise<Reply>;

function normalize(method: string, path: string): string {
  const p = path
    .replace(/^\/v1\/transactions\/[^/]+$/, "/v1/transactions/:id")
    .replace(/^\/v1\/plan\/[^/]+$/, "/v1/plan/:month")
    .replace(/^\/v1\/imports\/[^/]+\/(preview|commit)$/, "/v1/imports/:id/$1")
    .replace(/^\/v1\/jobs\/[^/]+$/, "/v1/jobs/:id");
  return `${method} ${p}`;
}

export interface MockApi {
  calls: Call[];
  of: (key: string) => Call[];
}

/** Replaces global `fetch`. Unhandled routes answer 404 with the API error envelope. */
export function mockApi(handlers: Record<string, Handler>): MockApi {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (input: URL | string, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input), "http://localhost");
    const headers = new Headers(init?.headers);
    const raw = init?.body;
    const body: unknown = typeof raw === "string" ? JSON.parse(raw) : raw ?? undefined;
    const call: Call = { method: init?.method ?? "GET", path: url.pathname, query: url.searchParams, headers, body };
    calls.push(call);
    const handler = handlers[normalize(call.method, call.path)];
    const reply = handler ? await handler(call) : { status: 404, body: { error: { code: "NOT_FOUND", message: "x", traceId: "t0" } } };
    return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200, headers: { "Content-Type": "application/json", "X-Trace-Id": "trace-test-1" } });
  });
  return { calls, of: (key) => calls.filter((c) => normalize(c.method, c.path) === key) };
}

export function apiError(status: number, code: string): Reply {
  return { status, body: { error: { code, message: "x", traceId: "trace-test-1" } } };
}

export const NEW_VERSION = "ffff000011112222";

/** A dashboard for any month: December is the snapshot; other months keep the shape with their own month key. */
export function dashboardFor(month: string | null, over: Partial<Dashboard> = {}): Dashboard {
  return { ...snapshot, ...(month ? { month } : {}), ...over };
}

export const txn = (over: Partial<Transaction> = {}): Transaction => ({
  id: "t-0001-aaaa", sourceId: "B1", date: "2026-12-02", kind: "expense", merchant: "סופר הדגמה", category: "groceries",
  categoryOrigin: "rule", amountAgorot: 12000, currency: "ILS", status: "posted", cycle: null, revision: 1, duplicateCandidate: false, ...over,
});

export const demoPreview = (over: Partial<Preview> = {}): Preview => ({
  importId: "imp-1", sourceId: "B1", previewVersion: "pv1", rowCount: 12, validRowCount: 12,
  totalDebitAgorot: 250000, totalCreditAgorot: 40000, coverage: { start: "2026-12-01", end: "2026-12-15" },
  sample: [{ rowNumber: 2, date: "2026-12-01", kind: "expense", merchant: "בית קפה דמה", category: null, amountAgorot: 4500, status: "posted" }],
  errors: [], ...over,
});
