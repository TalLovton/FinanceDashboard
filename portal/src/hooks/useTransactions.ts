import { useCallback, useEffect, useRef, useState } from "react";
import type { Transaction } from "@/models";
import { api } from "@/services/endpoints";
import { isAbort, toFailure, type Failure } from "./remote";

export interface TransactionRange {
  from?: string;
  to?: string;
}

export interface TransactionFilters {
  category?: string;
  sourceId?: string;
}

export type PatchResult = "ok" | "conflict" | "failed";

export interface UseTransactions {
  items: readonly Transaction[];
  loading: boolean;
  loadingMore: boolean;
  error: Failure | undefined;
  hasMore: boolean;
  loadMore: () => void;
  reload: () => void;
  /** Category change with `If-Match`. A 409/412 reloads the list so the user sees the current revision. */
  patchCategory: (txn: Transaction, category: string) => Promise<PatchResult>;
}

/** One page at a time, cursor-based. Changing the range or filters starts over and aborts the old request. */
export function useTransactions(range: TransactionRange, filters: TransactionFilters): UseTransactions {
  const [items, setItems] = useState<readonly Transaction[]>([]);
  const [cursor, setCursor] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<Failure | undefined>();
  const [tick, setTick] = useState(0);
  const ctl = useRef<AbortController | null>(null);
  const query = { from: range.from, to: range.to, category: filters.category, sourceId: filters.sourceId };
  const key = JSON.stringify(query);

  useEffect(() => {
    const c = new AbortController();
    ctl.current = c;
    setLoading(true);
    setError(undefined);
    api.transactions(query, { signal: c.signal }).then(
      (page) => {
        if (c.signal.aborted) return;
        setItems(page.items);
        setCursor(page.nextCursor ?? undefined);
        setLoading(false);
      },
      (e: unknown) => {
        if (c.signal.aborted || isAbort(e)) return;
        setError(toFailure(e));
        setLoading(false);
      },
    );
    return () => c.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick]);

  const loadMore = useCallback(() => {
    if (!cursor || loadingMore) return;
    const c = ctl.current ?? new AbortController();
    setLoadingMore(true);
    api.transactions({ ...query, cursor }, { signal: c.signal }).then(
      (page) => {
        if (c.signal.aborted) return;
        setItems((prev) => [...prev, ...page.items]);
        setCursor(page.nextCursor ?? undefined);
        setLoadingMore(false);
      },
      (e: unknown) => {
        if (isAbort(e)) return;
        setError(toFailure(e));
        setLoadingMore(false);
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cursor, loadingMore, key]);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  const patchCategory = useCallback(async (txn: Transaction, category: string): Promise<PatchResult> => {
    try {
      const updated = await api.patchCategory(txn.id, txn.revision, category);
      setItems((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      return "ok";
    } catch (e) {
      const f = toFailure(e);
      if (f.status === 409 || f.status === 412) {
        reload();
        return "conflict";
      }
      setError(f);
      return "failed";
    }
  }, [reload]);

  return { items, loading, loadingMore, error, hasMore: cursor !== undefined, loadMore, reload, patchCategory };
}
