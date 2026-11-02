import { JobForm } from "@/components/projects/job-form";
import { tenantQuery } from "@/lib/auth/session";
import { CRM_EDITORS } from "@/lib/crm/shared";
import { getContact } from "@/lib/crm/contacts";
import { jobFormOptions } from "@/lib/projects/jobs";
import { createJobAction } from "../actions";

export const metadata = { title: "New job" };

export default async function NewJobPage({ searchParams }: { searchParams: Promise<{ contact?: string }> }) {
  const sp = await searchParams;
  const { options, contact } = await tenantQuery(async (tx) => {
    const options = await jobFormOptions(tx);
    const contact = options.contacts.some((c) => c.id === sp.contact) ? await getContact(tx, sp.contact!) : null;
    return { options, contact };
  }, CRM_EDITORS);
  return (
    <div className="mx-auto grid max-w-3xl gap-5">
      <h1 className="text-2xl font-semibold tracking-tight">New job</h1>
      <JobForm
        action={createJobAction}
        values={{
          name: "",
          contactId: contact?.id ?? null,
          type: "other",
          status: "planning",
          ownerId: null,
          contractValue: null,
          budget: null,
          startDate: null,
          targetEndDate: null,
          description: null,
          siteAddress: contact?.address ?? {},
        }}
        {...options}
        cancelHref={contact ? `/contacts/${contact.id}` : "/jobs"}
        submitLabel="Create job"
      />
    </div>
  );
}
