import { AlertTriangle, CheckCircle2, Clock, Loader2, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { he } from "@/copy/he";
import { formatShortDate, formatTimestamp } from "@/utils/dates";
import { Badge } from "../primitives/badge";

export type DataState = "ok" | "stale" | "syncing" | "failed";

export interface DataStatusProps {
  state: DataState;
  /** Accounting date the data is complete to (YYYY-MM-DD). */
  asOf?: string;
  /** UTC timestamp of the last refresh attempt. */
  lastAttemptUtc?: string;
  demo?: boolean;
  /** Show the v1 read-only bank chip. */
  bankOff?: boolean;
  className?: string;
}

const STATE: Record<DataState, { label: string; icon: React.ReactNode; variant: "success" | "warning" | "info" | "danger" }> = {
  ok: { label: he.status.ok, icon: <CheckCircle2 aria-hidden="true" />, variant: "success" },
  stale: { label: he.status.stale, icon: <Clock aria-hidden="true" />, variant: "warning" },
  syncing: { label: he.status.syncing, icon: <Loader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none" />, variant: "info" },
  failed: { label: he.status.failed, icon: <AlertTriangle aria-hidden="true" />, variant: "danger" },
};

export function DataStatus({ state, asOf, lastAttemptUtc, demo, bankOff, className }: DataStatusProps) {
  const s = STATE[state];
  return (
    <div className={cn("flex flex-wrap items-center gap-2 text-caption text-fg-muted", className)}>
      {demo ? <Badge variant="warning">{he.status.demo}</Badge> : null}
      <span aria-live="polite" className="inline-flex">
        <Badge variant={s.variant}>{s.icon}{s.label}</Badge>
      </span>
      {asOf ? <span>{he.status.asOf} <bdi className="num">{formatShortDate(asOf)}</bdi></span> : null}
      {lastAttemptUtc ? <span>{he.status.lastAttempt} <bdi className="num">{formatTimestamp(lastAttemptUtc)}</bdi></span> : null}
      {bankOff ? <Badge variant="outline"><Lock aria-hidden="true" />{he.status.bank}</Badge> : null}
    </div>
  );
}
