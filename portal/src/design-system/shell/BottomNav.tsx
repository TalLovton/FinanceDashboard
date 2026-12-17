import { NavLink } from "react-router";
import { cn } from "@/lib/utils";
import { he } from "@/copy/he";
import { NAV_ITEMS } from "./nav";

/** Mobile bottom navigation: five items, 56px high, safe-area aware. */
export function BottomNav() {
  return (
    <nav
      aria-label={he.nav.main}
      className="fixed inset-x-0 bottom-0 z-20 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]"
    >
      {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            cn("flex h-14 min-w-11 flex-1 flex-col items-center justify-center gap-0.5 text-micro", isActive ? "text-brand" : "text-fg-muted")
          }
        >
          <Icon aria-hidden="true" className="size-5" />
          <span className="truncate">{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
