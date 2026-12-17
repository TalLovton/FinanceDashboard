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

/** Runs `load` whenever `deps` change; the previous request is aborted. No fetch outlives its component. */
export function useRemote<T>(load: (signal: AbortSignal) => Promise<T>, deps: readonly unknown[], enabled = true): UseRemote<T> {
  const [state, setState] = useState<Remote<T>>(enabled ? { status: "loading" } : { status: "idle" });
  const [tick, setTick] = useState(0);
  const last = useRef<T | undefined>(undefined);
  const loader = useRef(load);
  loader.current = load;

  useEffect(() => {
    if (!enabled) return;
    const ctl = new AbortController();
    setState({ status: "loading", previous: last.current });
    loader.current(ctl.signal).then(
      (data) => {
        if (ctl.signal.aborted) return;
        last.current = data;
        setState({ status: "ready", data });
      },
      (e: unknown) => {
        if (ctl.signal.aborted || isAbort(e)) return;
        setState({ status: "error", error: toFailure(e), previous: last.current });
      },
    );
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick, enabled]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { state, reload };
}
