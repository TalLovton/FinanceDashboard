/**
 * The upload seam (mirrors the API's UploadStrategy). Cloud: announce, then POST the file straight to private storage,
 * then wait for the server-side check of the object. Local (or an API without presigned uploads): multipart through the API.
 * The first answer decides the mode for the rest of the session.
 */
import type { Endpoints } from "./endpoints";
import { ApiError, postFormToStorage } from "./http";

const TYPES: Record<string, string> = {
  ".csv": "text/csv",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

export interface UploadDeps {
  sleep: (ms: number) => Promise<void>;
  post: typeof postFormToStorage;
  pollMs: number;
  maxPolls: number;
}

const defaults: UploadDeps = { sleep: (ms) => new Promise((r) => setTimeout(r, ms)), post: postFormToStorage, pollMs: 1000, maxPolls: 60 };

let presigned: boolean | undefined;

export function resetUploadMode(): void {
  presigned = undefined;
}

function contentType(file: File): string {
  const dot = file.name.lastIndexOf(".");
  return (dot >= 0 && TYPES[file.name.slice(dot).toLowerCase()]) || file.type || "application/octet-stream";
}

async function sha256Hex(file: Blob): Promise<string> {
  const bytes = await new Response(file).arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Returns the import id once the file is ready to preview. */
export async function uploadFile(api: Endpoints, sourceId: string, file: File, deps: UploadDeps = defaults): Promise<string> {
  if (presigned !== false) {
    try {
      const created = await api.createUpload({ sourceId, sha256: await sha256Hex(file), sizeBytes: file.size, contentType: contentType(file) });
      presigned = true;
      await deps.post(created.upload.url, created.upload.fields, file);
      await waitForCheck(api, created.importId, deps);
      return created.importId;
    } catch (e) {
      const unavailable = e instanceof ApiError && (e.code === "PRESIGNED_UPLOAD_UNAVAILABLE" || e.status === 404) && presigned !== true;
      if (!unavailable) throw e;
      presigned = false;
    }
  }
  return (await api.createImport(sourceId, file)).importId;
}

async function waitForCheck(api: Endpoints, importId: string, deps: UploadDeps): Promise<void> {
  for (let i = 0; i < deps.maxPolls; i++) {
    try {
      const job = await api.job(importId);
      if (job.status === "needs_review") return;
      if (job.status === "failed") throw new ApiError(422, job.errorCode ?? "UPLOAD_REJECTED", "The uploaded file was rejected");
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) throw e; // the job appears when the storage event is processed
    }
    await deps.sleep(deps.pollMs);
  }
  throw new ApiError(504, "UPLOAD_TIMEOUT", "The uploaded file was not checked in time");
}
