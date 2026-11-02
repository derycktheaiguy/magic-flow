import Link from "next/link";
import { MemoryList } from "@/components/ai/memory-list";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { listMemories, queueCounts } from "@/lib/ai/memory";
import { tenantQuery } from "@/lib/auth/session";
import { cn } from "@/lib/utils";
import { ReadNotesButton } from "./read-notes-button";

export const metadata = { title: "AI memory" };

export default async function MemorySettings({
  searchParams,
}: {
  searchParams: Promise<{ show?: string }>;
}) {
  const show = (await searchParams).show === "rejected" ? "rejected" : "active";
  const { items, counts } = await tenantQuery(
    async (tx) => ({
      items: await listMemories(tx, { status: show }),
      counts: await queueCounts(tx),
    }),
    ["owner", "admin"],
  );
  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>AI memory</CardTitle>
          <CardDescription>
            When someone saves a note, the assistant reads it and keeps the
            facts worth remembering: who decides, budget, timing, gate codes,
            how they like to be reached. Each fact points back to its record.
            Mark them right or wrong, or fix the wording; a correction always
            wins, and a fact marked wrong is never learned again.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
          <span>
            <strong>{counts.done}</strong> notes read
          </span>
          {counts.waiting > 0 && (
            <span>
              <strong>{counts.waiting}</strong> waiting
            </span>
          )}
          {counts.failed > 0 && (
            <span className="text-destructive">
              <strong>{counts.failed}</strong> could not be read
            </span>
          )}
          <ReadNotesButton />
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle>What it remembers</CardTitle>
          <nav className="flex gap-1 text-sm" aria-label="Show">
            {(["active", "rejected"] as const).map((k) => (
              <Link
                key={k}
                href={k === "active" ? "/settings/ai/memory" : "/settings/ai/memory?show=rejected"}
                aria-current={show === k ? "page" : undefined}
                className={cn(
                  "rounded-md px-3 py-1.5 font-medium",
                  show === k ? "bg-secondary text-secondary-foreground" : "text-muted-foreground hover:bg-muted",
                )}
              >
                {k === "active" ? "In use" : "Marked wrong"}
              </Link>
            ))}
          </nav>
        </CardHeader>
        <CardContent>
          {items.length ? (
            <MemoryList items={items} admin showSubject />
          ) : (
            <p className="text-sm text-muted-foreground">
              {show === "active"
                ? "Nothing yet. Save a note on a client, or press Read notes now to learn from the notes you already have."
                : "Nothing marked wrong."}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
