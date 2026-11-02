import { AudienceBuilder } from "@/components/marketing/audience-builder";
import { requireSession } from "@/lib/auth/session";
import { CRM_EDITORS } from "@/lib/crm/shared";
import { AUDIENCE_IDEAS } from "@/lib/marketing/audiences";
import { audienceOptions } from "@/lib/marketing/options";

export const metadata = { title: "New list" };

export default async function NewAudiencePage({
  searchParams,
}: {
  searchParams: Promise<{ idea?: string }>;
}) {
  const s = await requireSession(CRM_EDITORS);
  const idea = AUDIENCE_IDEAS[Number((await searchParams).idea)];
  return (
    <div className="mx-auto grid max-w-6xl gap-5">
      <h1 className="text-2xl font-semibold tracking-tight">New list</h1>
      <AudienceBuilder
        initial={{
          name: idea?.name ?? "",
          description: idea?.description ?? "",
          filters: idea?.filters ?? { channel: "email" },
        }}
        options={audienceOptions()}
        canExport={["owner", "admin", "manager"].includes(s.role)}
      />
    </div>
  );
}
