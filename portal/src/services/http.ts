/**
 * The only module that calls `fetch`. Sends the bearer token from the auth stub, an Idempotency-Key on writes and
 * If-Match on edits, and turns the API error envelope into an ApiError that exposes the traceId.
 * Nothing here logs request or response content.
 */

export interface AuthProvider {
  getAccessToken(): string | null;
}

/** Local-mode stub: no token. Real Cognito wiring replaces this later; never read a secret from VITE_*. */
export const anonymousAuth: AuthProvider = { getAccessToken: () => null };

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly traceId: string | undefined;

  constructor(status: number, code: string, message: string, traceId?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.traceId = traceId;
  }
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  formData?: FormData;
  /** Reuse the same key when retrying one user action. */
  idempotencyKey?: string;
  /** Current revision of the record being edited. */
  ifMatch?: number | string;
  signal?: AbortSignal;
}

export interface HttpClient {
  request<T>(path: string, opts?: RequestOptions): Promise<T>;
  /** A file download with the same auth and error handling (the bearer token cannot ride on a plain link). */
  requestBlob(path: string, opts?: RequestOptions): Promise<Blob>;
}

export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

function isErrorEnvelope(v: unknown): v is { error: { code: string; message: string; traceId: string } } {
  if (typeof v !== "object" || v === null || !("error" in v)) return false;
  const e = (v as { error: unknown }).error;
  return typeof e === "object" && e !== null && "code" in e && "message" in e;
}

async function toApiError(res: Response): Promise<ApiError> {
  const traceHeader = res.headers.get("X-Trace-Id") ?? undefined;
  try {
    const body: unknown = await res.json();
    if (isErrorEnvelope(body)) {
      return new ApiError(res.status, body.error.code, body.error.message, body.error.traceId ?? traceHeader);
    }
  } catch {
    // Not JSON: fall through to a generic error.
  }
  return new ApiError(res.status, "UNKNOWN", "Request failed", traceHeader);
}

export function createHttpClient(
  baseUrl: string = import.meta.env.VITE_API_BASE_URL ?? "",
  auth: AuthProvider = anonymousAuth,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): HttpClient {
  async function send(path: string, opts: RequestOptions, accept: string): Promise<Response> {
    const url = new URL(path, baseUrl || window.location.origin);
    for (const [k, v] of Object.entries(opts.query ?? {})) {
      if (v !== undefined) url.searchParams.set(k, String(v));
    }
    const headers = new Headers({ Accept: accept });
    const token = auth.getAccessToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    if (opts.idempotencyKey) headers.set("Idempotency-Key", opts.idempotencyKey);
    if (opts.ifMatch !== undefined) headers.set("If-Match", String(opts.ifMatch));
    let body: BodyInit | undefined;
    if (opts.formData) body = opts.formData;
    else if (opts.body !== undefined) {
      headers.set("Content-Type", "application/json");
      body = JSON.stringify(opts.body);
    }
    const res = await fetchImpl(url, { method: opts.method ?? "GET", headers, body, signal: opts.signal ?? null });
    if (!res.ok) throw await toApiError(res);
    return res;
  }
  return {
    async request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
      return (await (await send(path, opts, "application/json")).json()) as T; // shape is validated at the typed endpoint wrappers
    },
    async requestBlob(path: string, opts: RequestOptions = {}): Promise<Blob> {
      return (await send(path, opts, "text/csv")).blob();
    },
  };
}

/**
 * Direct upload to private storage with a presigned POST form (the API never sees the bytes). No Authorization header and
 * no cookies: the signed policy is the credential. The file must be the last form field.
 */
export async function postFormToStorage(
  url: string,
  fields: Record<string, string>,
  file: Blob,
  fetchImpl: typeof fetch = (...args) => fetch(...args),
): Promise<void> {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  form.set("file", file);
  const res = await fetchImpl(url, { method: "POST", body: form, credentials: "omit" });
  if (!res.ok) throw new ApiError(res.status === 413 ? 413 : 502, "UPLOAD_FAILED", "Upload to storage failed");
}
