import { DealForm } from "@/components/boards/deal-form";
import { tenantQuery } from "@/lib/auth/session";
import { dealFormOptions, ensureSalesBoard, listBoards } from "@/lib/boards/deals";
import { CRM_EDITORS } from "@/lib/crm/shared";
import { createDealAction } from "../actions";

export const metadata = { title: "New deal" };

export default async function NewDealPage({ searchParams }: { searchParams: Promise<{ board?: string; contact?: string }> }) {
  const sp = await searchParams;
  const { pipelineId, options } = await tenantQuery(async (tx, s) => {
    const boards = await listBoards(tx);
    const pipelineId = boards.find((b) => b.id === sp.board && b.kind === "sales")?.id ?? (await ensureSalesBoard(tx, s));
    return { pipelineId, options: await dealFormOptions(tx, pipelineId) };
  }, CRM_EDITORS);
  const contactId = options.contacts.some((c) => c.id === sp.contact) ? sp.contact! : null;
  return (
    <div className="mx-auto grid max-w-3xl gap-5">
      <h1 className="text-2xl font-semibold tracking-tight">New deal</h1>
      <DealForm
        action={createDealAction}
        values={{
          title: "",
          contactId,
          pipelineId,
          stageId: options.stages[0]?.id ?? "",
          ownerId: null,
          value: null,
          probability: null,
          expectedCloseDate: null,
          lostReason: null,
        }}
        {...options}
        cancelHref={contactId ? `/contacts/${contactId}` : `/boards/${pipelineId}`}
        submitLabel="Create deal"
      />
    </div>
  );
}
