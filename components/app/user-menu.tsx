"use client";

import { Check, ChevronsUpDown, LayoutPanelLeft, LayoutPanelTop, LogOut, Palette, PanelsTopLeft, Settings } from "lucide-react";
import Link from "next/link";
import { useTransition } from "react";
import { setMyNavLayoutAction, setMyThemeAction } from "@/app/(app)/settings/actions";
import { signOutAction } from "@/app/(auth)/actions";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { THEMES, themeTokens } from "@/lib/theme/themes";
import { cn } from "@/lib/utils";

export type ShellUser = { name: string; email: string; role: string; themeOverride: string | null };

const swatch = (id: (typeof THEMES)[number]["id"]) => {
  const [l, c, h] = themeTokens(id).primary;
  const [bl, bc, bh] = themeTokens(id).background;
  return { background: `linear-gradient(135deg, oklch(${bl} ${bc} ${bh}) 50%, oklch(${l} ${c} ${h}) 50%)` };
};

const LAYOUTS = [
  { id: "sidebar", label: "Side menu", icon: LayoutPanelLeft },
  { id: "top", label: "Top menu", icon: LayoutPanelTop },
] as const;

export function UserMenu({
  user,
  orgTheme,
  navLayout,
  compact,
}: {
  user: ShellUser;
  orgTheme: string;
  navLayout: "sidebar" | "top";
  compact?: boolean;
}) {
  const [pending, start] = useTransition();
  const initials = user.name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const current = user.themeOverride ?? null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          "flex items-center gap-3 rounded-lg text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          compact ? "size-10 justify-center" : "h-12 w-full px-2 hover:bg-sidebar-accent",
        )}
        aria-label="Account menu"
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
          {initials}
        </span>
        {!compact && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{user.name}</span>
              <span className="block truncate text-xs capitalize opacity-75">{user.role}</span>
            </span>
            <ChevronsUpDown className="size-4 opacity-60" />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={compact ? "end" : "start"} side={compact ? "bottom" : "top"} className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="truncate">{user.email}</DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center gap-2">
            <Palette className="size-4" /> Theme
          </DropdownMenuLabel>
          <DropdownMenuItem disabled={pending} onClick={() => start(() => setMyThemeAction(null))} className="h-10">
            <span className="size-5 rounded-full border" style={swatch(orgTheme as never)} />
            Company default
            {current === null && <Check className="ml-auto size-4" />}
          </DropdownMenuItem>
          {THEMES.map((t) => (
            <DropdownMenuItem key={t.id} disabled={pending} onClick={() => start(() => setMyThemeAction(t.id))} className="h-10">
              <span className="size-5 rounded-full border" style={swatch(t.id)} />
              {t.label}
              {current === t.id && <Check className="ml-auto size-4" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator className="hidden md:block" />
        {/* Phones always use the bottom tab bar, so the choice only shows on wider screens. */}
        <DropdownMenuGroup className="hidden md:block">
          <DropdownMenuLabel className="flex items-center gap-2">
            <PanelsTopLeft className="size-4" /> Menu position
          </DropdownMenuLabel>
          {LAYOUTS.map(({ id, label, icon: Icon }) => (
            <DropdownMenuItem key={id} disabled={pending} onClick={() => start(() => setMyNavLayoutAction(id))} className="h-10">
              <Icon className="size-4" />
              {label}
              {navLayout === id && <Check className="ml-auto size-4" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {/* Settings is off the phone tab bar, so it lives here too. */}
        <DropdownMenuItem className="h-10" render={<Link href="/settings" />}>
          <Settings className="size-4" /> Settings
        </DropdownMenuItem>
        <DropdownMenuItem className="h-10" onClick={() => start(() => signOutAction())}>
          <LogOut className="size-4" /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
