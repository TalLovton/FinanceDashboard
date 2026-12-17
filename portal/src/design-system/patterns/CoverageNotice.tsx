import { Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { he } from "@/copy/he";
import { formatShortDate } from "@/utils/dates";

export interface CoverageNoticeProps {
  partial: boolean;
  /** Declared coverage, ISO dates; shown so a partial number is never silent. */
  start: string | null;
  end: string | null;
  className?: string;
}

/** Renders only for partial coverage. A partial month is never compared with a full one. */
export function CoverageNotice({ partial, start, end, className }: CoverageNoticeProps) {
  if (!partial) return null;
  return (
    <div role="status" className={cn("flex items-start gap-3 rounded-md border border-line bg-warning-bg p-3 text-warning-fg", className)}>
      <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
      <div className="text-body-sm">
        <p className="font-medium">{he.states.partialTitle}</p>
        <p>{he.states.partialBody}</p>
        {start && end ? (
          <p className="text-caption">
            {he.states.partialRange}: <bdi className="num">{formatShortDate(start)}</bdi>–<bdi className="num">{formatShortDate(end)}</bdi>
          </p>
        ) : null}
      </div>
    </div>
  );
}
