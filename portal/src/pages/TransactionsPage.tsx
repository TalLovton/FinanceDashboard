import { useEffect, useMemo, useState } from "react";
import { TransactionCardList, TransactionTable, categoryLabel } from "@/components/finance";
import { he } from "@/copy/he";
import { ErrorState, Money } from "@/design-system/patterns";
import { Button } from "@/design-system/primitives/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/design-system/primitives/dialog";
import { Input } from "@/design-system/primitives/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/design-system/primitives/select";
import { useToast } from "@/design-system/primitives/toast";
import { useDashboardData } from "@/hooks/DashboardContext";
import { toFailure } from "@/hooks/remote";
import { useFilters } from "@/hooks/useFilters";
import { useIsDesktop } from "@/hooks/useMediaQuery";
import { useTransactions } from "@/hooks/useTransactions";
import type { Transaction } from "@/models";
import { api } from "@/services/endpoints";
import { formatShortDate } from "@/utils/dates";
import { monthRange } from "@/utils/months";

const CATEGORIES = Object.keys(he.categories);
const ALL = "__all__";

interface DuplicateReviewProps {
  txn: Transaction | null;
  all: readonly Transaction[];
  onClose: () => void;
}

/** Shows the suspected pair. The decision endpoint is 501 in v1 local mode: that is shown as "not available yet". */
function DuplicateReview({ txn, all, onClose }: DuplicateReviewProps) {
  const [note, setNote] = useState<string | null>(null);
  const pair = txn ? all.filter((t) => t.duplicateCandidate && t.sourceId === txn.sourceId && t.date === txn.date && t.amountAgorot === txn.amountAgorot) : [];

  async function decide(decision: string): Promise<void> {
    if (!txn) return;
    try {
      await api.reviewDuplicate(txn.id, txn.revision, decision);
      onClose();
    } catch (e) {
      setNote(toFailure(e).status === 501 ? he.transactionsPage.notAvailable : toFailure(e).message);
    }
  }

  return (
    <Dialog open={txn !== null} onOpenChange={(o) => { if (!o) { setNote(null); onClose(); } }}>
      <DialogContent>
        <DialogTitle className="text-h3 font-semibold">{he.transactionsPage.reviewTitle}</DialogTitle>
        <DialogDescription className="text-body-sm text-fg-muted">{he.transactionsPage.reviewBody}</DialogDescription>
        {pair.length < 2 ? <p className="text-body-sm">{he.transactionsPage.noPair}</p> : (
          <ul className="flex flex-col gap-2">
            {pair.map((t) => (
              <li key={t.id} className="flex items-baseline justify-between gap-2 rounded-md border border-line p-3">
                <span><bdi>{t.merchant}</bdi> · <bdi className="num">{formatShortDate(t.date)}</bdi></span>
                <Money agorot={Math.abs(t.amountAgorot)} />
              </li>
            ))}
          </ul>
        )}
        {note ? <p role="status" className="text-body-sm font-medium">{note}</p> : null}
        <div className="flex gap-2">
          <Button onClick={() => void decide("duplicate")}>{he.transactionsPage.isDuplicate}</Button>
          <Button variant="secondary" onClick={() => void decide("separate")}>{he.transactionsPage.notDuplicate}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function TransactionsPage() {
  const { month } = useDashboardData();
  const dashboard = useDashboardData();
  const { filters, setFilters } = useFilters();
  const isDesktop = useIsDesktop();
  const toast = useToast();
  const [reviewing, setReviewing] = useState<Transaction | null>(null);
  const range = month ? monthRange(month) : {};
  const tx = useTransactions(range, { category: filters.category, sourceId: filters.sourceId });
  const ids = useMemo(() => (filters.ids ? new Set(filters.ids.split(",")) : null), [filters.ids]);
  const q = filters.q?.trim().toLowerCase();

  // A warning link shows specific transactions: keep paging until they are all loaded (or there are no more pages).
  useEffect(() => {
    if (ids && tx.hasMore && !tx.loadingMore && !tx.loading && tx.items.filter((t) => ids.has(t.id)).length < ids.size) tx.loadMore();
  }, [ids, tx]);

  const visible = tx.items.filter((t) => (!ids || ids.has(t.id)) && (!q || t.merchant.toLowerCase().includes(q)));

  async function change(t: Transaction, category: string): Promise<void> {
    const result = await tx.patchCategory(t, category);
    if (result === "conflict") toast({ title: he.transactionsPage.conflict, variant: "warning" });
    else if (result === "ok") dashboard.reload();
  }

  const categoryCell = (t: Transaction) => (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Select value={t.category} onValueChange={(v) => void change(t, v)}>
        <SelectTrigger aria-label={`${he.transactionsPage.changeCategory}: ${t.merchant}`} className="h-9 w-44">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c} value={c}>{categoryLabel(c)}</SelectItem>)}</SelectContent>
      </Select>
      {t.duplicateCandidate ? <Button size="sm" variant="ghost" onClick={() => setReviewing(t)}>{he.transactionsPage.reviewDuplicate}</Button> : null}
    </span>
  );

  const byId = new Map(tx.items.map((t) => [t.id, t] as const));
  const error = tx.error ? { message: tx.error.message, traceId: tx.error.traceId, onRetry: tx.reload } : undefined;
  const List = isDesktop ? TransactionTable : TransactionCardList;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input aria-label={he.transactionsPage.search} placeholder={he.transactionsPage.search} className="w-56"
          value={filters.q ?? ""} onChange={(e) => setFilters({ q: e.target.value })} />
        <Select value={filters.category ?? ALL} onValueChange={(v) => setFilters({ category: v === ALL ? undefined : v })}>
          <SelectTrigger aria-label={he.transactionsPage.category} className="w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{he.transactionsPage.allCategories}</SelectItem>
            {CATEGORIES.map((c) => <SelectItem key={c} value={c}>{categoryLabel(c)}</SelectItem>)}
          </SelectContent>
        </Select>
        {ids ? (
          <span className="flex items-center gap-2 text-body-sm">
            {he.transactionsPage.selectedOnly}
            <Button size="sm" variant="ghost" onClick={() => setFilters({ ids: undefined })}>{he.transactionsPage.clearSelection}</Button>
          </span>
        ) : null}
      </div>
      {error && tx.items.length === 0 ? <ErrorState {...error} /> : (
        <List items={visible} loading={tx.loading || month === undefined} error={error} categoryCell={(t) => { const full = byId.get(t.id); return full ? categoryCell(full) : null; }} />
      )}
      {tx.hasMore && !ids ? (
        <div><Button variant="secondary" disabled={tx.loadingMore} onClick={tx.loadMore}>{he.transactionsPage.loadMore}</Button></div>
      ) : null}
      <DuplicateReview txn={reviewing} all={tx.items} onClose={() => setReviewing(null)} />
    </div>
  );
}
