import { forwardRef, type ButtonHTMLAttributes } from "react";
import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md border font-medium transition-colors duration-(--motion-fast) select-none disabled:pointer-events-none disabled:border-transparent disabled:bg-subtle disabled:text-fg-disabled [&_svg]:size-5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "border-transparent bg-brand text-on-brand hover:bg-brand/90",
        secondary: "border-line-input bg-surface text-fg hover:bg-subtle",
        ghost: "border-transparent bg-transparent text-fg hover:bg-subtle",
        danger: "border-transparent bg-danger text-on-danger hover:bg-danger/90",
      },
      // 44px minimum touch target: sm shrinks only on md+ (pointer) screens.
      size: {
        md: "h-11 min-w-11 px-4 text-label",
        sm: "h-11 min-w-11 px-3 text-body-sm md:h-9 md:min-w-9",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant, size, asChild = false, type, ...props },
  ref,
) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      ref={ref}
      type={asChild ? undefined : (type ?? "button")}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
});
