import { describe, expect, it, vi } from "vitest";
import { ApiError, createHttpClient } from "./http";

function mockFetch(res: Response) {
  return vi.fn<typeof fetch>().mockResolvedValue(res);
}

describe("http client", () => {
  it("sends bearer, Idempotency-Key and If-Match, and never a household id", async () => {
    const f = mockFetch(Response.json({ ok: true }));
    const http = createHttpClient("http://api.test", { getAccessToken: () => "t-123" }, f);
    await http.request("/v1/plan/2026-12", { method: "PUT", body: { a: 1 }, idempotencyKey: "k1", ifMatch: 3 });
    const [url, init] = f.mock.calls[0]!;
    const h = new Headers(init?.headers);
    expect(String(url)).toBe("http://api.test/v1/plan/2026-12");
    expect(h.get("Authorization")).toBe("Bearer t-123");
    expect(h.get("Idempotency-Key")).toBe("k1");
    expect(h.get("If-Match")).toBe("3");
    expect([...h.keys()].join(",")).not.toMatch(/household/i);
  });
  it("omits Authorization when there is no token and builds the query string", async () => {
    const f = mockFetch(Response.json({}));
    await createHttpClient("http://api.test", { getAccessToken: () => null }, f).request("/v1/dashboard", {
      query: { month: "2026-12", sourceId: undefined },
    });
    const [url, init] = f.mock.calls[0]!;
    expect(String(url)).toBe("http://api.test/v1/dashboard?month=2026-12");
    expect(new Headers(init?.headers).has("Authorization")).toBe(false);
  });
  it("turns the error envelope into an ApiError carrying the traceId", async () => {
    const body = { error: { code: "REVISION_MISMATCH", message: "changed", traceId: "abc123" } };
    const f = mockFetch(Response.json(body, { status: 409 }));
    const http = createHttpClient("http://api.test", { getAccessToken: () => null }, f);
    const err = await http.request("/v1/x").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 409, code: "REVISION_MISMATCH", traceId: "abc123" });
  });
  it("falls back to the X-Trace-Id header for non-JSON failures", async () => {
    const f = mockFetch(new Response("<html>", { status: 502, headers: { "X-Trace-Id": "hdr1" } }));
    const err = await createHttpClient("http://api.test", { getAccessToken: () => null }, f)
      .request("/v1/x")
      .catch((e: unknown) => e);
    expect(err).toMatchObject({ status: 502, code: "UNKNOWN", traceId: "hdr1" });
  });
});
