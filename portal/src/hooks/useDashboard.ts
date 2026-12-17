import type { Dashboard } from "@/models";
import { api } from "@/services/endpoints";
import type { Filters } from "./useFilters";
import { useRemote, type UseRemote } from "./remote";

/** The dashboard snapshot for one month and source filter. Filters come from the URL (see `useFilters`). */
export function useDashboard(month: string | undefined, filters: Pick<Filters, "sourceId">, enabled = true): UseRemote<Dashboard> {
  return useRemote((signal) => api.dashboard({ month, sourceId: filters.sourceId }, { signal }), [month, filters.sourceId], enabled);
}
