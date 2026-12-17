import { forwardRef } from "react";
import { Progress as ProgressPrimitive } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const indicator = cva("h-full rounded-full transition-[width] duration-(--motion-base)", {
  variants: { tone: { default: "bg-brand", savings: "bg-savings", warning: "bg-warning" } },
  defaultVariants: { tone: "default" },
});

export interface ProgressProps
  extends Omit<React.ComponentPropsWithoutRef<typeof ProgressPrimitive.Root>, "value" | "max">,
    VariantProps<typeof indicator> {
  value: number;
  max: number;
  /** Accessible name, e.g. "התקדמות לעבר יעד החיסכון". */
  "aria-label": string;
}

/** The fill starts at the inline-start edge (right in RTL). Percentages come from the caller's numbers only. */
export const Progress = forwardRef<HTMLDivElement, ProgressProps>(function Progress(
  { value, max, tone, className, ...props },
  ref,
) {
  const clamped = Math.min(Math.max(value, 0), max);
  const pct = max > 0 ? Math.round((clamped / max) * 100) : 0;
  return (
    <ProgressPrimitive.Root
      ref={ref}
      value={clamped}
      max={max}
      className={cn("h-2 w-full overflow-hidden rounded-full bg-subtle", className)}
      {...props}
    >
      <ProgressPrimitive.Indicator className={indicator({ tone })} style={{ width: `${pct}%` }} />
    </ProgressPrimitive.Root>
  );
});
