import { CheckCircle2, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { he } from "@/copy/he";
import { Card, CardState, Money, type AsyncProps } from "@/design-system/patterns";
import { Badge } from "@/design-system/primitives/badge";
import { Button } from "@/design-system/primitives/button";
import type { Warnings } from "@/models";
import { formatShortDate } from "@/utils/dates";
import { formatPctTenths } from "@/utils/money";
import { categoryLabel } from "./txnDisplay";

export type WarningGroup = "duplicates" | "subscriptions" | "increases";

export interface WarningCardProps extends AsyncProps {
  warnings: Warnings | undefined;
  /** `ids` are the transactions behind the group (empty for category increases). */
  onShowTransactions?: (group: WarningGroup, ids: string[], category?: string) => void;
}

interface GroupProps {
  title: string;
  count: number;
  unavailable?: boolean;
  children: ReactNode;
}

function Group({ title, count, unavailable, children }: GroupProps) {
  return (
    <section className="flex flex-col gap-2 border-t border-line pt-3 first:border-t-0 first:pt-0">
      <h3 className="flex items-center gap-2 text-h5 font-semibold">
        {title}
        <Badge variant={count > 0 ? "warning" : "neutral"}>{unavailable ? "—" : count}</Badge>
      </h3>
      {unavailable ? <p className="text-body-sm text-fg-muted">{he.warnings.insufficient}</p> : children}
    </section>
  );
}

function Item({ title, reason, amount, action }: { title: ReactNode; reason: string; amount: ReactNode; action?: ReactNode }) {
  return (
    <li className="flex flex-col gap-1 rounded-sm bg-warning-bg p-3 text-warning-fg">
      <div className="flex items-baseline justify-between gap-2 text-body-sm font-medium"><span>{title}</span><span>{amount}</span></div>
      <p className="text-caption">{reason}</p>
      {action}
    </li>
  );
}

function ShowButton({ onClick }: { onClick?: () => void }) {
  return onClick ? <Button variant="secondary" size="sm" className="self-start" onClick={onClick}>{he.warnings.showTransactions}</Button> : null;
}

export function WarningCard({ warnings, onShowTransactions, loading, error }: WarningCardProps) {
  const limited = warnings?.state === "insufficient_history";
  const clean = warnings !== undefined && !limited && warnings.duplicatePairs === 0 && warnings.subscriptionCount === 0 && warnings.topIncreases.length === 0;
  return (
    <Card title={he.warnings.title}>
      <CardState loading={loading} error={error} empty={warnings === undefined}>
        {clean ? (
          <p className="flex items-center gap-2 text-body-sm text-success"><CheckCircle2 aria-hidden="true" className="size-5" />{he.warnings.clean}</p>
        ) : (
          <div className="flex flex-col gap-3">
            <Group title={he.warnings.duplicates} count={warnings?.duplicatePairs ?? 0}>
              <ul className="flex flex-col gap-2">
                {warnings?.duplicates.map((d) => (
                  <Item key={d.transactionIds.join("|")} title={<><TriangleAlert aria-hidden="true" className="me-1 inline size-4" />{d.merchant}</>}
                    reason={`${he.warnings.reasonDuplicate} · ${formatShortDate(d.date)}`} amount={<Money agorot={d.amountAgorot} />}
                    action={<ShowButton onClick={onShowTransactions && (() => onShowTransactions("duplicates", d.transactionIds))} />} />
                ))}
              </ul>
            </Group>
            <Group title={he.warnings.subscriptions} count={warnings?.subscriptionCount ?? 0} unavailable={limited}>
              <ul className="flex flex-col gap-2">
                {warnings?.subscriptions.map((s) => (
                  <Item key={s.transactionIds.join("|")} title={s.merchant} amount={<Money agorot={s.amountAgorot} />}
                    reason={`${he.warnings.reasonSubscription} · ${s.occurrences} ${he.warnings.occurrences}`}
                    action={<ShowButton onClick={onShowTransactions && (() => onShowTransactions("subscriptions", s.transactionIds))} />} />
                ))}
              </ul>
            </Group>
            <Group title={he.warnings.increases} count={warnings?.topIncreases.length ?? 0} unavailable={limited}>
              <ul className="flex flex-col gap-2">
                {warnings?.topIncreases.map((i) => (
                  <Item key={i.category} title={categoryLabel(i.category)}
                    amount={<Money agorot={i.deltaAgorot} explicitPlus />}
                    reason={i.isNew || i.pctTenths === null ? he.warnings.newCategory : `${he.warnings.reasonIncrease} (${formatPctTenths(i.pctTenths, { explicitPlus: true })})`}
                    action={<ShowButton onClick={onShowTransactions && (() => onShowTransactions("increases", [], i.category))} />} />
                ))}
              </ul>
            </Group>
          </div>
        )}
      </CardState>
    </Card>
  );
}

