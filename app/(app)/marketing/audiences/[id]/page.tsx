import Link from "next/link";
import { notFound } from "next/navigation";
import { AudienceBuilder } from "@/components/marketing/audience-builder";
import { tenantQuery } from "@/lib/auth/session";
import { CRM_EDITORS, isUuid } from "@/lib/crm/shared";
import { getAudience } from "@/lib/marketing/audiences";
import { audienceOptions } from "@/lib/marketing/options";

export const metadata = { title: "List" };

export default async function AudiencePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const data = await tenantQuery(async (tx, s) => {
    const a = await getAudience(tx, id);
    return a && { a, role: s.role };
  }, CRM_EDITORS);
  if (!data) notFound();
  const { a, role } = data;
  return (
    <div className="mx-auto grid max-w-6xl gap-5">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <Link
          href="/marketing"
          className="hover:text-foreground hover:underline"
        >
          Marketing
        </Link>
      </nav>
      <h1 className="text-2xl font-semibold tracking-tight">{a.name}</h1>
      <AudienceBuilder
        key={a.updatedAt.toISOString()}
        id={id}
        initial={{
          name: a.name,
          description: a.description ?? "",
          filters: a.filters,
        }}
        options={audienceOptions()}
        canExport={["owner", "admin", "manager"].includes(role)}
      />
    </div>
  );
}
