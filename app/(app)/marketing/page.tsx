import { Lightbulb, Mail, Plus, Users } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { tenantQuery } from "@/lib/auth/session";
import { CRM_EDITORS } from "@/lib/crm/shared";
import {
  AUDIENCE_IDEAS,
  listAudiences,
  previewAudience,
} from "@/lib/marketing/audiences";
import { timeAgo } from "@/lib/format";

export const metadata = { title: "Marketing" };

export default async function MarketingPage() {
  const lists = await tenantQuery(async (tx) => {
    const all = await listAudiences(tx);
    return Promise.all(
      all.map(async (a) => ({
        ...a,
        count: (await previewAudience(tx, a.filters, 0)).count,
      })),
    );
  }, CRM_EDITORS);
  return (
    <div className="mx-auto grid max-w-6xl gap-6">
      <div className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-semibold tracking-tight">Marketing</h1>
          <p className="text-muted-foreground">
            Keep past clients coming back. Build a list once; it stays up to
            date as work gets done.
          </p>
        </div>
        <Link
          href="/marketing/audiences/new"
          className={buttonVariants({ size: "lg" })}
        >
          <Plus /> New list
        </Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="size-4" aria-hidden /> Your lists
          </CardTitle>
          <CardDescription>
            Each list re-checks who belongs every time you open or download it.
            Clients marked &quot;do not serve&quot; are always left out.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {lists.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No lists yet. Start from an idea below.
            </p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {lists.map((a) => (
                <li key={a.id}>
                  <Link
                    href={`/marketing/audiences/${a.id}`}
                    className="flex items-center gap-3 p-3 hover:bg-accent"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        {a.name}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {a.description ?? `Updated ${timeAgo(a.updatedAt)}`}
                      </span>
                    </span>
                    <span className="text-lg font-semibold tabular-nums">
                      {a.count.toLocaleString()}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lightbulb className="size-4" aria-hidden /> Ideas that bring work
            back
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          {AUDIENCE_IDEAS.map((idea, i) => (
            <Link
              key={idea.name}
              href={`/marketing/audiences/new?idea=${i}`}
              className="rounded-lg border p-4 hover:bg-accent"
            >
              <p className="font-medium">{idea.name}</p>
              <p className="text-sm text-muted-foreground">
                {idea.description}
              </p>
            </Link>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Mail className="size-4" aria-hidden /> Sending newsletters and
            specials
          </CardTitle>
          <CardDescription>
            Sending from Magic Flow arrives with email and text in Phase 2:
            templates, scheduled campaigns and drip sequences to these same
            lists, with an unsubscribe link and your business address on every
            email, and unsubscribes honored automatically. Until then, download
            a list as CSV for your email tool or a flyer mail merge.
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
