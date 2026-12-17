import { forwardRef } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { Button, type ButtonProps } from "./button";

const iconVariants = cva("px-0", {
  variants: { size: { md: "size-11", sm: "size-11 md:size-9" } },
  defaultVariants: { size: "md" },
});

export interface IconButtonProps
  extends Omit<ButtonProps, "children" | "aria-label">,
    VariantProps<typeof iconVariants> {
  /** Required accessible name (Hebrew, from copy/he.ts). */
  label: string;
  icon: React.ReactNode;
  /** Mirror in RTL: only for icons that mean "next/back" (chevrons, arrows). Trend arrows must not mirror. */
  mirror?: boolean;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, icon, mirror = false, variant = "ghost", size, className, ...props },
  ref,
) {
  return (
    <Button
      ref={ref}
      variant={variant}
      aria-label={label}
      className={cn(iconVariants({ size }), mirror && "rtl:[&_svg]:-scale-x-100", className)}
      {...props}
    >
      <span aria-hidden="true" className="inline-flex">
        {icon}
      </span>
    </Button>
  );
});
