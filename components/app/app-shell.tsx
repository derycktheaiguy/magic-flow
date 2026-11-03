"use client";

import {
  Building2,
  CalendarDays,
  ListChecks,
  Megaphone,
  Sparkles,
  FolderKanban,
  HardHat,
  LayoutDashboard,
  Settings,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AssistantToggle, useAssistant } from "@/components/ai/assistant-panel";
import { cn } from "@/lib/utils";
import { UserMenu, type ShellUser } from "./user-menu";

// `phase` items show in the nav so the product shape is visible, but stay
// disabled until their screens ship. `phone: false` items stay off the phone
// tab bar to keep it to six; they are one tap away elsewhere.
const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/contacts", label: "Contacts", icon: Users },
  { href: "/companies", label: "Companies", icon: Building2, phone: false },
  { href: "/boards", label: "Boards", icon: FolderKanban },
  { href: "/jobs", label: "Jobs", icon: HardHat },
  { href: "/calendar", label: "Calendar", icon: CalendarDays },
  { href: "/tasks", label: "Tasks", icon: ListChecks },
  { href: "/marketing", label: "Marketing", icon: Megaphone, phone: false },
  { href: "/assistant", label: "Assistant", icon: Sparkles, phone: false },
  { href: "/settings", label: "Settings", icon: Settings, phone: false },
] as const;

export type NavLayout = "sidebar" | "top";

export function AppShell({
  user,
  orgName,
  orgTheme,
  navLayout,
  children,
}: {
  user: ShellUser;
  orgName: string;
  orgTheme: string;
  navLayout: NavLayout;
  children: React.ReactNode;
}) {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  const top = navLayout === "top";
  const assistant = useAssistant();

  return (
    // From 1280px the open assistant docks on the right and the page narrows
    // to make room; below that it lays over the page.
    <div className={cn("flex min-h-dvh", top && "flex-col", assistant.open && "xl:pr-96")}>
      {top ? (
        <header className="sticky top-0 z-30 hidden h-16 shrink-0 items-center gap-6 border-b border-sidebar-border bg-sidebar px-6 text-sidebar-foreground md:flex">
          <Link href="/" className="flex min-w-0 shrink-0 items-center gap-3">
            <img src="/icon.svg" alt="" className="size-8 rounded-lg" />
            <span className="hidden max-w-48 truncate font-semibold tracking-tight 2xl:block">{orgName}</span>
          </Link>
          {/* Labels need about 1440px. Below that the four desktop-only links
              go to icons first, then all of them under laptop width; labels
              stay for screen readers and as tooltips. The nav never widens the page. */}
          <nav className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none]" aria-label="Main">
            {NAV.map((item) => {
              const Icon = item.icon;
              if ("phase" in item)
                return (
                  <span
                    key={item.href}
                    className="hidden h-10 shrink-0 items-center gap-2 rounded-lg px-3 text-sm text-sidebar-foreground/55 xl:flex"
                    title={`Arrives in Phase ${item.phase}`}
                  >
                    <Icon className="size-4" />
                    {item.label}
                  </span>
                );
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={item.label}
                  aria-current={active(item.href) ? "page" : undefined}
                  className={cn(
                    "flex h-10 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                    active(item.href) && "bg-sidebar-primary text-sidebar-primary-foreground hover:bg-sidebar-primary hover:text-sidebar-primary-foreground",
                  )}
                >
                  <Icon className="size-4" />
                  <span className={"phone" in item ? "sr-only 2xl:not-sr-only" : "sr-only lg:not-sr-only"}>{item.label}</span>
                </Link>
              );
            })}
          </nav>
          <AssistantToggle />
          <UserMenu user={user} orgTheme={orgTheme} navLayout={navLayout} compact />
        </header>
      ) : (
        <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:flex">
          <div className="flex h-16 items-center gap-3 px-5">
            <img src="/icon.svg" alt="" className="size-8 rounded-lg" />
            <span className="min-w-0 flex-1 truncate font-semibold tracking-tight">{orgName}</span>
            <AssistantToggle className="-mr-2 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground" />
          </div>
          <nav className="grid gap-1 px-3 py-2" aria-label="Main">
            {NAV.map((item) => {
              const Icon = item.icon;
              if ("phase" in item)
                return (
                  <span
                    key={item.href}
                    className="flex h-11 items-center gap-3 rounded-lg px-3 text-sm text-sidebar-foreground/55"
                    title={`Arrives in Phase ${item.phase}`}
                  >
                    <Icon className="size-5" />
                    {item.label}
                    <span className="ml-auto rounded-md border border-sidebar-border px-1.5 text-xs">Soon</span>
                  </span>
                );
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active(item.href) ? "page" : undefined}
                  className={cn(
                    "flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                    active(item.href) && "bg-sidebar-primary text-sidebar-primary-foreground hover:bg-sidebar-primary hover:text-sidebar-primary-foreground",
                  )}
                >
                  <Icon className="size-5" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
          <div className="mt-auto border-t border-sidebar-border p-3">
            <UserMenu user={user} orgTheme={orgTheme} navLayout={navLayout} />
          </div>
        </aside>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur md:hidden">
          <img src="/icon.svg" alt="" className="size-7 rounded-lg" />
          <span className="truncate font-semibold">{orgName}</span>
          <div className="ml-auto flex items-center gap-1">
            <AssistantToggle />
            <UserMenu user={user} orgTheme={orgTheme} navLayout={navLayout} compact />
          </div>
        </header>
        <main className="flex-1 px-4 pt-6 pb-28 md:px-8 md:pb-10">{children}</main>
      </div>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-20 grid auto-cols-fr grid-flow-col border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        {NAV.filter((n) => !("phase" in n) && !("phone" in n)).map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active(item.href) ? "page" : undefined}
              className={cn(
                "flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium text-muted-foreground",
                active(item.href) && "text-primary",
              )}
            >
              <Icon className="size-6" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
