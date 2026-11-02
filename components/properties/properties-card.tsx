import { Home, Plus } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { listProperties } from "@/lib/properties/properties";
import { propertyLabel } from "@/lib/properties/properties";

// A client's or company's properties, each with its work so far.
export function PropertiesCard({
  items,
  addHref,
}: {
  items: Awaited<ReturnType<typeof listProperties>>;
  addHref?: string;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2">
          <Home className="size-4" aria-hidden /> Properties
          <span className="text-sm font-normal text-muted-foreground">
            {items.length}
          </span>
        </CardTitle>
        {addHref && (
          <Link
            href={addHref}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <Plus /> Add property
          </Link>
        )}
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No properties yet. One is added for you when a job gets a site
            address.
          </p>
        ) : (
          <ul className="grid gap-2">
            {items.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/properties/${p.id}`}
                  className="flex items-center gap-3 rounded-lg border p-3 hover:bg-accent"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">
                      {propertyLabel(p)}
                    </span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {[
                        p.name ? p.address.line1 : null,
                        p.address.city,
                        p.neighborhood,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "No address"}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-sm">
                    <span className="block font-semibold tabular-nums">
                      {p.jobCount} {p.jobCount === 1 ? "job" : "jobs"}
                    </span>
                    {p.openJobs > 0 && (
                      <span className="text-xs text-primary">
                        {p.openJobs} open
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
