import { useCallback, useRef, useState } from "react";
import type { Dashboard, PlanIn, PlanOut } from "@/models";
import { api } from "@/services/endpoints";
import { newIdempotencyKey } from "@/services/http";
import { toFailure, useRemote, type Failure } from "./remote";

/** What the form needs from a plan. */
export type PlanView = Pick<Dashboard["plan"], "configured" | "plannedIncome" | "savingsTarget" | "allowDeficit" | "effectiveMonth">;

export interface UsePlan {
  /** The plan for the month: the dashboard's, or for a month that has not begun, the plan in force from `GET /v1/plan`. */
  plan: PlanView | undefined;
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
  // The version of the plan in force goes back as If-Match: a second, older editor gets a 409, not a silent overwrite.
  const { state: versionState, reload: reloadVersion } = useRemote((signal) => api.getPlan(month as string, { signal }), [month], month !== undefined);
  const planVersion = versionState.status === "ready" ? versionState.data?.planVersion : undefined;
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
      setSaved(await api.putPlan(month, input, attempt.current.key, planVersion));
      attempt.current = null;
      reload();
      reloadVersion();
      onSaved?.();
      return true;
    } catch (e) {
      const failure = toFailure(e);
      setSaveError(failure);
      if (failure.code === "PLAN_VERSION_MISMATCH") {  // someone else saved first: take their plan, then ask again
        attempt.current = null;
        reload();
        reloadVersion();
      }
      return false;
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }, [month, onSaved, reload, reloadVersion, planVersion]);

  // Only the answer for this month counts: a previous month's plan must never pre-fill another month's form.
  // A future month has no dashboard yet (422): the form is still usable, so this is not shown as an error. It starts from
  // the plan that applies to that month (the server's answer for that very month), so a change of target keeps the income.
  const futureMonth = state.status === "error" && state.error.code === "FUTURE_MONTH";
  const inForce = versionState.status === "ready" ? versionState.data : undefined;
  const plan: PlanView | undefined = state.status === "ready" ? state.data.plan
    : futureMonth && inForce
      ? { configured: true, plannedIncome: inForce.plannedIncomeAgorot, savingsTarget: inForce.savingsTargetAgorot,
          allowDeficit: inForce.allowDeficit, effectiveMonth: inForce.effectiveMonth }
      : undefined;
  return {
    plan,
    loading: month === undefined || state.status === "loading" || (futureMonth && versionState.status === "loading"),
    loadError: state.status === "error" && !futureMonth ? state.error : undefined,
    saving, saveError, saved, save,
  };
}
