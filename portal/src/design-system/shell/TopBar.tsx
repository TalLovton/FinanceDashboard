import { Eye, EyeOff, Moon, RefreshCw, SlidersHorizontal, Sun, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { he } from "@/copy/he";
import { useFilters, type ViewMonths } from "@/hooks/useFilters";
import { DataStatus, type DataStatusProps } from "../patterns/DataStatus";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle, DrawerTrigger } from "../primitives/drawer";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../primitives/dropdown-menu";
import { IconButton } from "../primitives/icon-button";
import { useTheme } from "../theme/ThemeProvider";
import { FilterBar, type SourceOption } from "./FilterBar";
import { MonthPicker, ViewSelect } from "./MonthPicker";

export interface ChromeData {
  months: readonly string[];
  availableViews: readonly ViewMonths[];
  sources: readonly SourceOption[];
  status: DataStatusProps;
  onRefresh?: () => void;
}

export interface TopBarProps extends ChromeData {
  title: string;
  isDesktop: boolean;
}

function ThemeAndPrivacy() {
  const { resolvedTheme, setTheme, privacy, setPrivacy } = useTheme();
  return (
    <>
      <IconButton
        label={he.theme.toggleLabel}
        icon={resolvedTheme === "dark" ? <Sun /> : <Moon />}
        onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      />
      <IconButton
        label={he.privacy.toggleLabel}
        icon={privacy ? <EyeOff /> : <Eye />}
        aria-pressed={privacy}
        onClick={() => setPrivacy(!privacy)}
      />
    </>
  );
}

function ProfileMenu() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label={he.topbar.profile} icon={<User />} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem disabled>{he.topbar.profileStub}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function FiltersSheet(props: Pick<TopBarProps, "sources" | "availableViews">) {
  const { filters, setFilters } = useFilters();
  return (
    <Drawer>
      <DrawerTrigger asChild>
        <IconButton label={he.topbar.filters} icon={<SlidersHorizontal />} />
      </DrawerTrigger>
      <DrawerContent side="bottom">
        <DrawerTitle className="text-h3 font-semibold">{he.topbar.filters}</DrawerTitle>
        <DrawerDescription className="sr-only">{he.topbar.source}</DrawerDescription>
        <div className="flex flex-col gap-3">
          <FilterBar sources={props.sources} sourceId={filters.sourceId} onSourceChange={(sourceId) => setFilters({ sourceId })} />
          <ViewSelect view={filters.view} availableViews={props.availableViews} onViewChange={(view) => setFilters({ view })} />
          <div className="flex gap-2"><ThemeAndPrivacy /></div>
        </div>
      </DrawerContent>
    </Drawer>
  );
}

export function TopBar(props: TopBarProps) {
  const { title, isDesktop, months, availableViews, sources, status, onRefresh } = props;
  const { filters, setFilters } = useFilters();
  const month = filters.month ?? months[months.length - 1];
  const picker = (
    <MonthPicker months={months} value={month} onChange={(m) => setFilters({ month: m })} view={filters.view}
      onViewChange={(view) => setFilters({ view })} availableViews={availableViews} compact={!isDesktop} />
  );
  return (
    <header className={cn("sticky top-0 z-10 flex flex-col gap-2 border-b border-line bg-canvas px-4 py-3 md:px-8")}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="min-w-0 flex-1 basis-40 truncate text-h2 font-bold">{title}</h1>
        {isDesktop ? (
          <>
            {picker}
            <FilterBar sources={sources} sourceId={filters.sourceId} onSourceChange={(sourceId) => setFilters({ sourceId })} />
            <ThemeAndPrivacy />
            <ProfileMenu />
          </>
        ) : (
          <FiltersSheet sources={sources} availableViews={availableViews} />
        )}
        <IconButton label={he.topbar.refresh} icon={<RefreshCw className={cn(status.state === "syncing" && "animate-spin motion-reduce:animate-none")} />}
          aria-busy={status.state === "syncing"} disabled={!onRefresh} onClick={onRefresh} />
      </div>
      {isDesktop ? null : <div className="flex justify-center">{picker}</div>}
      <DataStatus {...status} />
    </header>
  );
}
