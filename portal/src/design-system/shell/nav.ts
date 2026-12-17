import { LayoutDashboard, PiggyBank, ReceiptText, Settings, Upload, type LucideIcon } from "lucide-react";
import { he } from "@/copy/he";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

/** The five v1 pages (06 §6). */
export const NAV_ITEMS: readonly NavItem[] = [
  { to: "/", label: he.nav.dashboard, icon: LayoutDashboard, end: true },
  { to: "/transactions", label: he.nav.transactions, icon: ReceiptText },
  { to: "/plan", label: he.nav.plan, icon: PiggyBank },
  { to: "/imports", label: he.nav.imports, icon: Upload },
  { to: "/settings", label: he.nav.settings, icon: Settings },
];
