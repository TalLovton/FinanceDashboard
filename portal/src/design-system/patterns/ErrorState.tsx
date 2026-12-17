import { OctagonAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { he } from "@/copy/he";
import { Button } from "../primitives/button";

export interface ErrorStateProps {
  title?: string;
  message?: string;
  /** Quoted so the owner can report the exact failed request. */
  traceId?: string;
  onRetry?: () => void;
  className?: string;
}

export function ErrorState({ title = he.states.errorTitle, message = he.states.errorBody, traceId, onRetry, className }: ErrorStateProps) {
  return (
    <div role="alert" className={cn("flex flex-col items-center gap-3 px-4 py-10 text-center", className)}>
      <OctagonAlert aria-hidden="true" className="size-8 text-danger" />
      <h2 className="text-h4 font-semibold">{title}</h2>
      <p className="max-w-md text-body-sm text-fg-muted">{message}</p>
      {traceId ? (
        <p className="text-caption text-fg-muted">
          {he.common.traceId}: <bdi className="num select-all" dir="ltr">{traceId}</bdi>
        </p>
      ) : null}
      {onRetry ? <Button variant="secondary" onClick={onRetry}>{he.common.retry}</Button> : null}
    </div>
  );
}
