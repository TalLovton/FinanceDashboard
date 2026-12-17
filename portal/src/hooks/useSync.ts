import { useCallback, useState } from "react";
import { api } from "@/services/endpoints";
import { toFailure, type Failure } from "./remote";

export type SyncState = { status: "idle" } | { status: "running" } | { status: "disabled" } | { status: "failed"; error: Failure };

export interface UseSync {
  state: SyncState;
  sync: () => Promise<SyncState["status"]>;
}

/** `POST /v1/sync`. In v1 the bank is off: `409 BANK_DISABLED` is an expected state, not a failure. */
export function useSync(): UseSync {
  const [state, setState] = useState<SyncState>({ status: "idle" });
  const sync = useCallback(async (): Promise<SyncState["status"]> => {
    setState({ status: "running" });
    try {
      await api.sync();
      setState({ status: "idle" });
      return "idle";
    } catch (e) {
      const f = toFailure(e);
      if (f.status === 409 && f.code === "BANK_DISABLED") {
        setState({ status: "disabled" });
        return "disabled";
      }
      setState({ status: "failed", error: f });
      return "failed";
    }
  }, []);
  return { state, sync };
}
