import { notFound } from "next/navigation";
import { DealForm } from "@/components/boards/deal-form";
import { TrashButton } from "@/components/crm/record-buttons";
import { tenantQuery } from "@/lib/auth/session";
import { dealFormOptions, getDeal } from "@/lib/boards/deals";
import { CRM_EDITORS, isUuid } from "@/lib/crm/shared";
import { trashDealAction, updateDealAction } from "../../actions";

export const metadata = { title: "Edit deal" };

export default async function EditDealPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const data = await tenantQuery(async (tx) => {
    const deal = await getDeal(tx, id);
    return deal && { deal, options: await dealFormOptions(tx, deal.pipelineId) };
  }, CRM_EDITORS);
  if (!data) notFound();
  const { deal: d, options } = data;
  return (
    <div className="mx-auto grid max-w-3xl gap-5">
      <h1 className="text-2xl font-semibold tracking-tight">Edit {d.title}</h1>
      <DealForm
        action={updateDealAction.bind(null, id)}
        values={{
          title: d.title,
          contactId: d.contactId,
          pipelineId: d.pipelineId,
          stageId: d.stageId,
          ownerId: d.ownerId,
          value: d.value,
          probability: d.probability === null ? null : String(Number(d.probability)),
          expectedCloseDate: d.expectedCloseDate,
          lostReason: d.lostReason,
        }}
        {...options}
        cancelHref={`/deals/${id}`}
        submitLabel="Save changes"
      />
      <div className="border-t pt-5">
        <TrashButton action={trashDealAction.bind(null, id)} what="deal" />
      </div>
    </div>
  );
}
