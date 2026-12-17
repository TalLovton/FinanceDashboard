import { useEffect, useState } from "react";
import type { Job } from "@/models";
import { api } from "@/services/endpoints";
import { isAbort, toFailure, type Failure } from "./remote";

export const TERMINAL_JOB_STATUSES = ["complete", "needs_review", "failed"] as const;

export function isTerminal(status: string): boolean {
  return (TERMINAL_JOB_STATUSES as readonly string[]).includes(status);
}

export type JobPhase = "idle" | "polling" | "done" | "timeout" | "error";

export interface UseJob {
  phase: JobPhase;
  /** Last status the server reported; kept after a poll failure. */
  job: Job | undefined;
  error: Failure | undefined;
}

export interface UseJobOptions {
  intervalMs?: number;
  timeoutMs?: number;
}

const IDLE: UseJob = { phase: "idle", job: undefined, error: undefined };
const STARTING: UseJob = { phase: "polling", job: undefined, error: undefined };

/** Polls `GET /v1/jobs/{id}` until a terminal status or the timeout. Stops on unmount (abort + cleared timer). */
export function useJob(id: string | undefined, { intervalMs = 1000, timeoutMs = 60_000 }: UseJobOptions = {}): UseJob {
  const [tracked, setTracked] = useState<UseJob & { id?: string }>(IDLE);
  const state: UseJob = !id ? IDLE : tracked.id === id ? tracked : STARTING;

  useEffect(() => {
    if (!id) return;
    const ctl = new AbortController();
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const poll = (): void => {
      api.job(id, { signal: ctl.signal }).then(
        (job) => {
          if (ctl.signal.aborted) return;
          if (isTerminal(job.status)) return setTracked({ id, phase: "done", job, error: undefined });
          if (Date.now() - started >= timeoutMs) return setTracked({ id, phase: "timeout", job, error: undefined });
          setTracked({ id, phase: "polling", job, error: undefined });
          timer = setTimeout(poll, intervalMs);
        },
        (e: unknown) => {
          if (ctl.signal.aborted || isAbort(e)) return;
          setTracked((s) => ({ id, phase: "error", job: s.id === id ? s.job : undefined, error: toFailure(e) }));
        },
      );
    };
    poll();
    return () => {
      ctl.abort();
      if (timer) clearTimeout(timer);
    };
  }, [id, intervalMs, timeoutMs]);

  return state;
}
