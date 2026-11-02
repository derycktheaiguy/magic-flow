"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Item = { id: string; label: string; group: string; phase?: number };

export function SettingsNav({ sections }: { sections: Item[] }) {
  const path = usePathname();
  const [q, setQ] = useState("");
  const shown = sections.filter((s) => s.label.toLowerCase().includes(q.trim().toLowerCase()));
  const groups = [...new Set(shown.map((s) => s.group))];
  return (
    <nav aria-label="Settings" className="grid content-start gap-4">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search settings" className="pl-9" aria-label="Search settings" />
      </div>
      {groups.map((g) => (
        <div key={g} className="grid gap-1">
          <p className="px-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{g}</p>
          {shown
            .filter((s) => s.group === g)
            .map((s) => {
              const href = `/settings/${s.id}`;
              const on = path === href;
              return (
                <Link
                  key={s.id}
                  href={href}
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    "flex h-10 items-center rounded-lg px-3 text-sm font-medium hover:bg-accent hover:text-accent-foreground",
                    on && "bg-accent text-accent-foreground",
                  )}
                >
                  {s.label}
                  {s.phase ? <span className="ml-auto text-xs text-muted-foreground">Phase {s.phase}</span> : null}
                </Link>
              );
            })}
        </div>
      ))}
      {shown.length === 0 && <p className="px-3 text-sm text-muted-foreground">No setting matches “{q}”.</p>}
    </nav>
  );
}
