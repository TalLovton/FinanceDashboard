import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiError, mockApi } from "@/test/mockApi";
import { api } from "./endpoints";
import { ApiError } from "./http";
import { resetUploadMode, uploadFile, type UploadDeps } from "./uploads";

const created = {
  importId: "imp-9", sourceId: "B1", sizeBytes: 3,
  upload: { url: "https://bucket.s3.eu-central-1.amazonaws.com/", fields: { key: "inbox/h/imp-9", policy: "p" }, maxBytes: 3, expiresInSeconds: 300 },
};

function deps(over: Partial<UploadDeps> = {}): UploadDeps & { post: ReturnType<typeof vi.fn> } {
  const post = vi.fn(async () => undefined);
  return { sleep: async () => undefined, post, pollMs: 0, maxPolls: 5, ...over } as UploadDeps & { post: ReturnType<typeof vi.fn> };
}

beforeEach(() => {
  resetUploadMode();
});

describe("uploadFile", () => {
  it("cloud: announces the file, posts it straight to storage, waits for the check, never sends bytes to the API", async () => {
    let polls = 0;
    const server = mockApi({
      "POST /v1/imports/uploads": () => ({ status: 201, body: created }),
      "GET /v1/jobs/:id": () => (++polls < 3 ? apiError(404, "JOB_NOT_FOUND") : { body: { jobId: "imp-9", status: "needs_review", stage: "preview", dataVersion: null, counts: null, errorCode: null } }),
    });
    const d = deps();
    const file = new File(["a,b"], "bank.csv", { type: "" });
    expect(await uploadFile(api, "B1", file, d)).toBe("imp-9");
    const body = server.of("POST /v1/imports/uploads")[0]?.body as Record<string, unknown>;
    expect(body.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(body).toMatchObject({ sourceId: "B1", sizeBytes: 3, contentType: "text/csv" });
    expect(d.post).toHaveBeenCalledWith(created.upload.url, created.upload.fields, file);
    expect(server.of("POST /v1/imports")).toHaveLength(0);
    expect(polls).toBe(3);
  });

  it("cloud: a rejected object surfaces its error code and never reaches preview", async () => {
    mockApi({
      "POST /v1/imports/uploads": () => ({ status: 201, body: created }),
      "GET /v1/jobs/:id": () => ({ body: { jobId: "imp-9", status: "failed", stage: "preview", dataVersion: null, counts: null, errorCode: "HASH_MISMATCH" } }),
    });
    await expect(uploadFile(api, "B1", new File(["a,b"], "bank.csv"), deps())).rejects.toMatchObject({ status: 422, code: "HASH_MISMATCH" });
  });

  it("cloud: gives up with a timeout when the object is never checked", async () => {
    mockApi({
      "POST /v1/imports/uploads": () => ({ status: 201, body: created }),
      "GET /v1/jobs/:id": () => apiError(404, "JOB_NOT_FOUND"),
    });
    await expect(uploadFile(api, "B1", new File(["a,b"], "bank.csv"), deps({ maxPolls: 2 }))).rejects.toMatchObject({ status: 504, code: "UPLOAD_TIMEOUT" });
  });

  it("cloud: a failed storage post is an error, not a silent fallback to the API", async () => {
    const server = mockApi({ "POST /v1/imports/uploads": () => ({ status: 201, body: created }) });
    const d = deps({ post: vi.fn(async () => { throw new ApiError(502, "UPLOAD_FAILED", "x"); }) as UploadDeps["post"] });
    await expect(uploadFile(api, "B1", new File(["a,b"], "bank.csv"), d)).rejects.toMatchObject({ code: "UPLOAD_FAILED" });
    expect(server.of("POST /v1/imports")).toHaveLength(0);
  });

  it("local: falls back to multipart once and remembers it", async () => {
    const server = mockApi({
      "POST /v1/imports/uploads": () => apiError(409, "PRESIGNED_UPLOAD_UNAVAILABLE"),
      "POST /v1/imports": () => ({ status: 201, body: { importId: "i1", sourceId: "B1", sizeBytes: 3 } }),
    });
    const d = deps();
    expect(await uploadFile(api, "B1", new File(["a,b"], "bank.csv"), d)).toBe("i1");
    expect(await uploadFile(api, "B1", new File(["a,b"], "bank.csv"), d)).toBe("i1");
    expect(server.of("POST /v1/imports/uploads")).toHaveLength(1); // not asked again
    expect(server.of("POST /v1/imports")).toHaveLength(2);
    expect(d.post).not.toHaveBeenCalled();
  });

  it("other API errors on the announce call are not hidden by the fallback", async () => {
    const server = mockApi({
      "POST /v1/imports/uploads": () => apiError(413, "FILE_TOO_LARGE"),
      "POST /v1/imports": () => ({ status: 201, body: { importId: "i1", sourceId: "B1", sizeBytes: 3 } }),
    });
    await expect(uploadFile(api, "B1", new File(["a,b"], "bank.csv"), deps())).rejects.toMatchObject({ status: 413 });
    expect(server.of("POST /v1/imports")).toHaveLength(0);
  });
});
