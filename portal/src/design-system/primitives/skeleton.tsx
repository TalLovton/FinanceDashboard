import { cn } from "@/lib/utils";

/** Placeholder block; size it to match the final layout. Hidden from assistive tech. */
export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden="true" className={cn("animate-pulse rounded-sm bg-subtle motion-reduce:animate-none", className)} {...props} />;
}
