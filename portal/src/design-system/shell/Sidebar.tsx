import { ChevronLeft } from "lucide-react";
import { NavLink } from "react-router";
import { cn } from "@/lib/utils";
import { he } from "@/copy/he";
import { IconButton } from "../primitives/icon-button";
import { Tooltip, TooltipContent, TooltipTrigger } from "../primitives/tooltip";
import { NAV_ITEMS } from "./nav";

export interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
}

/** Desktop sidebar on the inline-start edge: 248px, or 72px with icons and tooltips. */
export function Sidebar({ collapsed, onToggle }: SidebarProps) {
  return (
    <aside className={cn("sticky top-0 flex h-dvh shrink-0 flex-col gap-2 border-e border-line bg-surface p-3 transition-[width] duration-(--motion-base)", collapsed ? "w-18" : "w-62")}>
      <nav aria-label={he.nav.main} className="flex flex-1 flex-col gap-1">
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <Tooltip key={to}>
            <TooltipTrigger asChild>
              <NavLink
                to={to}
                end={end}
                aria-label={collapsed ? label : undefined}
                className={({ isActive }) =>
                  cn("flex h-11 items-center gap-3 rounded-md px-3 text-label transition-colors duration-(--motion-fast) hover:bg-subtle", isActive ? "bg-subtle text-brand" : "text-fg")
                }
              >
                <Icon aria-hidden="true" className="size-5 shrink-0" />
                {collapsed ? null : <span className="truncate">{label}</span>}
              </NavLink>
            </TooltipTrigger>
            {collapsed ? <TooltipContent side="left">{label}</TooltipContent> : null}
          </Tooltip>
        ))}
      </nav>
      <IconButton
        label={collapsed ? he.nav.expand : he.nav.collapse}
        icon={<ChevronLeft className={cn(collapsed && "rotate-180")} />}
        mirror
        aria-expanded={!collapsed}
        onClick={onToggle}
        className="self-end"
      />
    </aside>
  );
}
