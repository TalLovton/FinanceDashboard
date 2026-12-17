import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, mockApi, txn } from "@/test/mockApi";
import { ApiError } from "@/services/http";
import { toFailure } from "./remote";
import { useImportFlow } from "./useImportFlow";
import { useJob } from "./useJob";
import { useSync } from "./useSync";
import { useTransactions } from "./useTransactions";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const job = (status: string) => ({ jobId: "j1", status, stage: "s", dataVersion: status === "complete" ? "v2" : null, errorCode: null, counts: null });

describe("toFailure", () => {
  it("maps statuses to Hebrew text and keeps the trace id", () => {
    const f = toFailure(new ApiError(409, "REVISION_MISMATCH", "x", "tr-1"));
    expect(f.message).toContain("הנתונים השתנו");
    expect(f.traceId).toBe("tr-1");
    expect(toFailure(new TypeError("fetch failed")).message).toContain("אין חיבור");
  });
});

describe("useJob", () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));

  it("polls until a terminal status and then stops", async () => {
    const seq = ["running", "running", "complete"];
    const api = mockApi({ "GET /v1/jobs/:id": () => ({ body: job(seq.shift() ?? "complete") }) });
    const { result } = renderHook(() => useJob("j1", { intervalMs: 100, timeoutMs: 10_000 }));
    await waitFor(() => expect(result.current.phase).toBe("done"));
    expect(result.current.job?.dataVersion).toBe("v2");
    const n = api.of("GET /v1/jobs/:id").length;
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(api.of("GET /v1/jobs/:id")).toHaveLength(n);
  });

  it("stops at the timeout and keeps the last status", async () => {
    mockApi({ "GET /v1/jobs/:id": () => ({ body: job("running") }) });
    const { result } = renderHook(() => useJob("j1", { intervalMs: 50, timeoutMs: 200 }));
    await waitFor(() => expect(result.current.phase).toBe("timeout"), { timeout: 3000 });
    expect(result.current.job?.status).toBe("running");
  });

  it("stops polling on unmount", async () => {
    const api = mockApi({ "GET /v1/jobs/:id": () => ({ body: job("running") }) });
    const { unmount } = renderHook(() => useJob("j1", { intervalMs: 50, timeoutMs: 10_000 }));
    await waitFor(() => expect(api.of("GET /v1/jobs/:id").length).toBeGreaterThan(0));
    unmount();
    const n = api.calls.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect(api.calls).toHaveLength(n);
  });
});

describe("useSync", () => {
  it("treats 409 BANK_DISABLED as the expected 'disabled' state", async () => {
    mockApi({ "POST /v1/sync": () => apiError(409, "BANK_DISABLED") });
    const { result } = renderHook(() => useSync());
    await act(async () => { await result.current.sync(); });
    expect(result.current.state.status).toBe("disabled");
  });

  it("any other failure is 'failed' with the trace id", async () => {
    mockApi({ "POST /v1/sync": () => apiError(500, "INTERNAL_ERROR") });
    const { result } = renderHook(() => useSync());
    await act(async () => { await result.current.sync(); });
    expect(result.current.state).toMatchObject({ status: "failed", error: { traceId: "trace-test-1" } });
  });
});

describe("useTransactions", () => {
  it("restarts from the first page when a filter changes", async () => {
    const api = mockApi({ "GET /v1/transactions": () => ({ body: { items: [txn()], nextCursor: null } }) });
    const { result, rerender } = renderHook(({ category }) => useTransactions({ from: "2026-12-01", to: "2026-12-31" }, { category }), {
      initialProps: { category: undefined as string | undefined },
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    rerender({ category: "dining" });
    await waitFor(() => expect(api.of("GET /v1/transactions")).toHaveLength(2));
    expect(api.of("GET /v1/transactions")[1]?.query.get("category")).toBe("dining");
  });
});

describe("useImportFlow", () => {
  it("sends one commit for concurrent confirms and reuses the key when a failed commit is retried", async () => {
    let attempts = 0;
    const api = mockApi({
      "POST /v1/imports": () => ({ status: 201, body: { importId: "i1", sourceId: "B1", sizeBytes: 1 } }),
      "POST /v1/imports/:id/preview": () => ({ body: { importId: "i1", sourceId: "B1", previewVersion: "pv", rowCount: 1, validRowCount: 1, totalDebitAgorot: 1, totalCreditAgorot: 0, coverage: null, sample: [], errors: [] } }),
      "POST /v1/imports/:id/commit": () => (++attempts === 1 ? apiError(500, "COMMIT_FAILED") : { status: 202, body: { jobId: "j1", status: "complete" } }),
    });
    const { result } = renderHook(() => useImportFlow());
    await act(async () => { await result.current.start("B1", new File(["x"], "a.csv")); });
    await act(async () => { await Promise.all([result.current.confirm(false), result.current.confirm(false)]); });
    expect(api.of("POST /v1/imports/:id/commit")).toHaveLength(1);
    expect(result.current.state.error?.traceId).toBe("trace-test-1");
    await act(async () => { await result.current.confirm(false); });
    const [a, b] = api.of("POST /v1/imports/:id/commit");
    expect(a?.headers.get("Idempotency-Key")).toBe(b?.headers.get("Idempotency-Key"));
    expect(result.current.state.phase).toBe("committed");
  });
});
