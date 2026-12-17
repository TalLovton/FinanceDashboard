import { forwardRef } from "react";
import { Switch as SwitchPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

/** The visible track is 24px high; the ::before pseudo-element extends the hit area to 44px. */
export const Switch = forwardRef<
  HTMLButtonElement,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitive.Root>
>(function Switch({ className, ...props }, ref) {
  return (
    <SwitchPrimitive.Root
      ref={ref}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-line-input bg-subtle transition-colors duration-(--motion-fast) before:absolute before:-inset-x-0 before:-inset-y-2.5 before:content-[''] data-[state=checked]:border-transparent data-[state=checked]:bg-brand disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="pointer-events-none block size-4 translate-x-1 rounded-full bg-fg transition-transform duration-(--motion-fast) data-[state=checked]:translate-x-6 data-[state=checked]:bg-on-brand rtl:-translate-x-1 rtl:data-[state=checked]:-translate-x-6" />
    </SwitchPrimitive.Root>
  );
});
