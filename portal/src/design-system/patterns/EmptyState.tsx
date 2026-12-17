import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ title, description, icon, action, className }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center gap-3 px-4 py-10 text-center", className)}>
      {icon ? <div aria-hidden="true" className="text-fg-muted [&_svg]:size-8">{icon}</div> : null}
      <h2 className="text-h4 font-semibold">{title}</h2>
      {description ? <p className="max-w-md text-body-sm text-fg-muted">{description}</p> : null}
      {action}
    </div>
  );
}
