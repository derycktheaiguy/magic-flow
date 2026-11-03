import { JobForm } from "@/components/projects/job-form";
import { tenantQuery } from "@/lib/auth/session";
import { CRM_EDITORS, isUuid } from "@/lib/crm/shared";
import { getProperty } from "@/lib/properties/properties";
import { getContact } from "@/lib/crm/contacts";
import { jobFormOptions } from "@/lib/projects/jobs";
import { createJobAction } from "../actions";

export const metadata = { title: "New job" };

export default async function NewJobPage({
  searchParams,
}: {
  searchParams: Promise<{ contact?: string; property?: string }>;
}) {
  const sp = await searchParams;
  const { options, contact, property } = await tenantQuery(async (tx) => {
    const property = sp.property && isUuid(sp.property) ? await getProperty(tx, sp.property) : null;
    const wanted = property?.contactId ?? sp.contact;
    const contact = wanted && isUuid(wanted) ? await getContact(tx, wanted) : null;
    // Starting from a client lists only their properties.
    const options = await jobFormOptions(tx, contact?.id);
    return { options, contact, property };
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
          siteAddress: property ? {} : (contact?.address ?? {}),
          propertyId: property?.id ?? null,
          neighborhood: property?.neighborhood ?? null,
          paymentMethod: null,
          carrierName: null,
          claimNumber: null,
          policyNumber: null,
          dateOfLoss: null,
          deductible: null,
          settlementBasis: null,
          adjusters: { field: null, desk: null, supervisor: null },
        }}
        {...options}
        cancelHref={
          property
            ? `/properties/${property.id}`
            : contact
              ? `/contacts/${contact.id}`
              : "/jobs"
        }
        submitLabel="Create job"
      />
    </div>
  );
}
