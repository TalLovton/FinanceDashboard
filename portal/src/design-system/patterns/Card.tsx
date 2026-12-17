import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { EmptyState } from "./EmptyState";
import { ErrorState } from "./ErrorState";
import { Skeleton } from "../primitives/skeleton";

export interface AsyncProps {
  loading?: boolean;
  error?: { message?: string; traceId?: string; onRetry?: () => void };
}

export interface CardProps {
  title: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Surface card with an accessible heading. Padding 20px (16px on mobile) per 06 §5. */
export function Card({ title, action, className, children }: CardProps) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cn("flex flex-col gap-3 rounded-lg border border-line bg-surface p-4 shadow-2 md:p-5", className)}>
      <div className="flex items-center justify-between gap-2">
        <h2 id={id} className="text-h4 font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export interface CardStateProps extends AsyncProps {
  empty?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  /** Skeleton shaped like the real content; a generic one is used when omitted. */
  skeleton?: ReactNode;
  children: ReactNode;
}

/** The loading / error / empty / ready switch shared by every data card. */
export function CardState({ loading, error, empty, emptyTitle, emptyDescription, skeleton, children }: CardStateProps) {
  if (error) return <ErrorState className="py-6" {...error} />;
  if (loading) {
    return (
      <div aria-busy="true" className="flex flex-col gap-2">
        {skeleton ?? (<><Skeleton className="h-8 w-1/2" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-2/3" /></>)}
      </div>
    );
  }
  if (empty) return <EmptyState className="py-6" title={emptyTitle ?? ""} description={emptyDescription} />;
  return <>{children}</>;
}
