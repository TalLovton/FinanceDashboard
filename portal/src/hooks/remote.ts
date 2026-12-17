import { useCallback, useEffect, useRef, useState } from "react";
import { he } from "@/copy/he";
import { ApiError } from "@/services/http";

export interface Failure {
  message: string;
  traceId?: string;
  status?: number;
  code?: string;
}

/** `previous` is the last consistent value, kept on screen while reloading or after a failed reload. */
export type Remote<T> =
  | { status: "idle" }
  | { status: "loading"; previous?: T }
  | { status: "ready"; data: T }
  | { status: "error"; error: Failure; previous?: T };

export function dataOf<T>(r: Remote<T>): T | undefined {
  if (r.status === "ready") return r.data;
  if (r.status === "loading" || r.status === "error") return r.previous;
  return undefined;
}

/** Hebrew text for an API failure. Never includes response content, only the status class. */
export function toFailure(e: unknown): Failure {
  if (e instanceof ApiError) {
    const message =
      e.status === 401 ? he.errors.unauthorized
        : e.status === 409 || e.status === 412 ? he.errors.conflict
          : e.status === 422 ? he.errors.validation
            : e.status === 413 ? he.errors.tooLarge
              : e.status === 501 ? he.errors.notImplemented
                : he.errors.generic;
    return { message, traceId: e.traceId, status: e.status, code: e.code };
  }
  return { message: he.errors.network };
}

export function isAbort(e: unknown): boolean {
  return e instanceof DOMException && e.name === "AbortError";
}

export interface UseRemote<T> {
  state: Remote<T>;
  reload: () => void;
}

interface Settled<T> {
  key: string;
  last: T | undefined;
  result: { ok: true; data: T } | { ok: false; error: Failure };
}

/**
 * Runs `load` whenever `deps` change or `reload()` is called; the previous request is aborted and none outlives the
 * component. The state is derived from the key of the request that settled, so a stale answer is never shown as current.
 */
export function useRemote<T>(load: (signal: AbortSignal) => Promise<T>, deps: readonly unknown[], enabled = true): UseRemote<T> {
  const [settled, setSettled] = useState<Settled<T> | null>(null);
  const [tick, setTick] = useState(0);
  const loader = useRef(load);
  useEffect(() => {
    loader.current = load;
  });
  const key = JSON.stringify([...deps, tick]);

  useEffect(() => {
    if (!enabled) return;
    const ctl = new AbortController();
    loader.current(ctl.signal).then(
      (data) => {
        if (!ctl.signal.aborted) setSettled({ key, last: data, result: { ok: true, data } });
      },
      (e: unknown) => {
        if (ctl.signal.aborted || isAbort(e)) return;
        setSettled((prev) => ({ key, last: prev?.last, result: { ok: false, error: toFailure(e) } }));
      },
    );
    return () => ctl.abort();
  }, [key, enabled]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  let state: Remote<T>;
  if (!enabled) state = { status: "idle" };
  else if (settled?.key === key) {
    state = settled.result.ok
      ? { status: "ready", data: settled.result.data }
      : { status: "error", error: settled.result.error, previous: settled.last };
  } else state = { status: "loading", previous: settled?.last };
  return { state, reload };
}
