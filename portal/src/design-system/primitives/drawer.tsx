import { forwardRef } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { he } from "@/copy/he";
import { IconButton } from "./icon-button";
import { overlayClasses, panelClasses } from "./dialog";

export const Drawer = DialogPrimitive.Root;
export const DrawerTrigger = DialogPrimitive.Trigger;
export const DrawerClose = DialogPrimitive.Close;
export const DrawerTitle = DialogPrimitive.Title;
export const DrawerDescription = DialogPrimitive.Description;

const drawerVariants = cva("fixed z-40 flex flex-col gap-4 overflow-y-auto p-6 data-open:animate-in data-closed:animate-out", {
  variants: {
    side: {
      /** Mobile bottom sheet (filters, methodology). Respects the iOS safe area. */
      bottom:
        "inset-x-0 bottom-0 max-h-5/6 rounded-t-lg pb-[env(safe-area-inset-bottom)] data-open:slide-in-from-bottom data-closed:slide-out-to-bottom",
      /** Side panel on the inline-end edge (left in RTL). */
      end: "inset-y-0 end-0 w-full max-w-sm data-open:slide-in-from-end data-closed:slide-out-to-end",
    },
  },
  defaultVariants: { side: "bottom" },
});

export const DrawerContent = forwardRef<
  HTMLDivElement,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & VariantProps<typeof drawerVariants>
>(function DrawerContent({ className, children, side, ...props }, ref) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={cn(overlayClasses, "z-40")} />
      <DialogPrimitive.Content ref={ref} className={cn(panelClasses, drawerVariants({ side }), className)} {...props}>
        {children}
        <DialogPrimitive.Close asChild>
          <IconButton label={he.common.close} icon={<X />} size="sm" className="absolute end-3 top-3" />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
});
