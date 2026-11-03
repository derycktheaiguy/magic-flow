import { notFound } from "next/navigation";
import { TrashButton } from "@/components/crm/record-buttons";
import { JobForm } from "@/components/projects/job-form";
import { tenantQuery } from "@/lib/auth/session";
import { CRM_EDITORS, isUuid } from "@/lib/crm/shared";
import { claimFor } from "@/lib/projects/insurance";
import { getJob, jobFormOptions, jobNo } from "@/lib/projects/jobs";
import { trashJobAction, updateJobAction } from "../../actions";

export const metadata = { title: "Edit job" };

export default async function EditJobPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const data = await tenantQuery(async (tx) => {
    const job = await getJob(tx, id);
    return (
      job && {
        job,
        options: await jobFormOptions(tx, job.contactId),
        claim: await claimFor(tx, job),
      }
    );
  }, CRM_EDITORS);
  if (!data) notFound();
  const { job: j, options, claim } = data;
  return (
    <div className="mx-auto grid max-w-3xl gap-5">
      <h1 className="text-2xl font-semibold tracking-tight">
        Edit {jobNo(j.jobNumber)} {j.name}
      </h1>
      <JobForm
        action={updateJobAction.bind(null, id)}
        values={{
          name: j.name,
          contactId: j.contactId,
          type: j.type,
          status: j.status,
          ownerId: j.ownerId,
          contractValue: j.contractValue,
          budget: j.budget,
          startDate: j.startDate,
          targetEndDate: j.targetEndDate,
          description: j.description,
          siteAddress: j.siteAddress,
          propertyId: j.propertyId,
          neighborhood: j.neighborhood,
          paymentMethod: j.paymentMethod,
          carrierName: claim.carrier?.name ?? null,
          claimNumber: j.claimNumber,
          policyNumber: j.policyNumber,
          dateOfLoss: j.dateOfLoss,
          deductible: j.deductible,
          settlementBasis: j.settlementBasis,
          adjusters: {
            field: claim.field,
            desk: claim.desk,
            supervisor: claim.supervisor,
          },
        }}
        {...options}
        cancelHref={`/jobs/${id}`}
        submitLabel="Save changes"
      />
      <div className="border-t pt-5">
        <TrashButton action={trashJobAction.bind(null, id)} what="job" />
      </div>
    </div>
  );
}
