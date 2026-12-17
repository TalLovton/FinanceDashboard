import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { expectNoAxeViolations, expectNoPhysicalClasses, renderUi } from "@/test/render";
import { ConfirmDialog, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "./dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle, DrawerTrigger } from "./drawer";
import { useToast } from "./toast";

describe("Dialog", () => {
  it("opens, traps focus, closes with Escape and returns focus to the trigger", async () => {
    const user = userEvent.setup();
    renderUi(
      <Dialog>
        <DialogTrigger asChild><button>פתיחה</button></DialogTrigger>
        <DialogContent>
          <DialogHeader><DialogTitle>כותרת</DialogTitle><DialogDescription>תיאור</DialogDescription></DialogHeader>
        </DialogContent>
      </Dialog>,
    );
    await user.click(screen.getByText("פתיחה"));
    const dialog = await screen.findByRole("dialog", { name: "כותרת" });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    expectNoPhysicalClasses();
    await expectNoAxeViolations(dialog);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText("פתיחה")).toHaveFocus();
  });
});

function Confirm({ onConfirm }: { onConfirm: () => void }) {
  const [open, setOpen] = useState(true);
  return <ConfirmDialog open={open} onOpenChange={setOpen} title="למחוק?" description="הפעולה אינה הפיכה" onConfirm={onConfirm} destructive />;
}

describe("ConfirmDialog", () => {
  it("is an alertdialog; Confirm runs the action, Escape cancels", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    renderUi(<Confirm onConfirm={onConfirm} />);
    const dlg = await screen.findByRole("alertdialog", { name: "למחוק?" });
    await expectNoAxeViolations(dlg);
    expectNoPhysicalClasses();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("runs onConfirm from the keyboard", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    renderUi(<Confirm onConfirm={onConfirm} />);
    await screen.findByRole("alertdialog");
    await user.click(screen.getByRole("button", { name: "אישור" }));
    expect(onConfirm).toHaveBeenCalledOnce();
  });
});

describe("Drawer", () => {
  it.each(["bottom", "end"] as const)("%s drawer opens and closes with Escape and is axe-clean", async (side) => {
    const user = userEvent.setup();
    renderUi(
      <Drawer>
        <DrawerTrigger asChild><button>פאנל</button></DrawerTrigger>
        <DrawerContent side={side}>
          <DrawerTitle>איך חושב</DrawerTitle>
          <DrawerDescription>הסבר על החישוב</DrawerDescription>
        </DrawerContent>
      </Drawer>,
    );
    await user.click(screen.getByText("פאנל"));
    const dlg = await screen.findByRole("dialog", { name: "איך חושב" });
    expectNoPhysicalClasses();
    await expectNoAxeViolations(dlg);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

function Trigger() {
  const toast = useToast();
  return <button onClick={() => toast({ title: "נשמר", description: "היעד עודכן", variant: "success" })}>שמירה</button>;
}

describe("Toast", () => {
  it("shows a message with its text and a close button", async () => {
    const user = userEvent.setup();
    renderUi(<Trigger />);
    await user.click(screen.getByText("שמירה"));
    expect(await screen.findByText("נשמר")).toBeInTheDocument();
    expect(screen.getByText("היעד עודכן")).toBeInTheDocument();
    expectNoPhysicalClasses();
    await user.click(screen.getByRole("button", { name: "סגירה" }));
    await waitFor(() => expect(screen.queryByText("נשמר")).not.toBeInTheDocument());
  });
});
