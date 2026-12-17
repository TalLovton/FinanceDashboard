import { useCallback, useRef, useState } from "react";
import type { Dashboard, PlanIn, PlanOut } from "@/models";
import { api } from "@/services/endpoints";
import { newIdempotencyKey } from "@/services/http";
import { toFailure, useRemote, type Failure } from "./remote";

export interface UsePlan {
  /** The plan the dashboard reports for the month (undefined when nothing was read, e.g. a future month). */
  plan: Dashboard["plan"] | undefined;
  loading: boolean;
  loadError: Failure | undefined;
  saving: boolean;
  saveError: Failure | undefined;
  saved: PlanOut | undefined;
  save: (input: PlanIn) => Promise<boolean>;
}

/**
 * Reads the plan for a month from the dashboard and writes it with `PUT /v1/plan/{month}`.
 * One Idempotency-Key per user action: a retry of the same input reuses it, changed input gets a new one.
 */
export function usePlan(month: string | undefined, onSaved?: () => void): UsePlan {
  const { state, reload } = useRemote((signal) => api.dashboard({ month }, { signal }), [month], month !== undefined);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<Failure | undefined>();
  const [saved, setSaved] = useState<PlanOut | undefined>();
  const attempt = useRef<{ signature: string; key: string } | null>(null);
  const busy = useRef(false);

  const save = useCallback(async (input: PlanIn): Promise<boolean> => {
    if (!month || busy.current) return false;
    busy.current = true;
    setSaving(true);
    setSaveError(undefined);
    const signature = `${month}|${JSON.stringify(input)}`;
    if (attempt.current?.signature !== signature) attempt.current = { signature, key: newIdempotencyKey() };
    try {
      setSaved(await api.putPlan(month, input, attempt.current.key));
      attempt.current = null;
      reload();
      onSaved?.();
      return true;
    } catch (e) {
      setSaveError(toFailure(e));
      return false;
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }, [month, onSaved, reload]);

  // Only the answer for this month counts: a previous month's plan must never pre-fill another month's form.
  const plan = state.status === "ready" ? state.data.plan : undefined;
  // A future month has no dashboard yet (422): the form is still usable, so this is not shown as an error.
  const futureMonth = state.status === "error" && state.error.code === "FUTURE_MONTH";
  return {
    plan,
    loading: month === undefined || state.status === "loading",
    loadError: state.status === "error" && !futureMonth ? state.error : undefined,
    saving, saveError, saved, save,
  };
}
