"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { tenantQuery } from "@/lib/auth/session";
import { CRM_EDITORS, isUuid } from "@/lib/crm/shared";
import {
  audienceFiltersSchema,
  previewAudience,
  saveAudience,
  trashAudience,
} from "@/lib/marketing/audiences";

export async function previewAudienceAction(raw: unknown) {
  const f = audienceFiltersSchema.safeParse(raw);
  if (!f.success)
    return { error: "Those filters don't look right. Refresh and try again." };
  return {
    preview: await tenantQuery(
      (tx) => previewAudience(tx, f.data, 25),
      CRM_EDITORS,
    ),
  };
}

export async function saveAudienceAction(input: {
  id?: string;
  name: string;
  description: string;
  filters: unknown;
}) {
  const f = audienceFiltersSchema.safeParse(input.filters);
  const name = input.name.trim().slice(0, 120);
  if (!f.success) return { error: "Those filters don't look right." };
  if (!name) return { error: "Name the list first." };
  if (input.id && !isUuid(input.id)) return { error: "Unknown list." };
  const id = await tenantQuery(
    (tx, s) =>
      saveAudience(tx, s, {
        id: input.id,
        name,
        description: input.description.trim().slice(0, 500) || null,
        filters: f.data,
      }),
    CRM_EDITORS,
  );
  if (!id) return { error: "This list was removed." };
  revalidatePath("/marketing");
  redirect(`/marketing/audiences/${id}`);
}

export async function trashAudienceAction(id: string) {
  if (!isUuid(id)) return;
  await tenantQuery((tx, s) => trashAudience(tx, s, id), CRM_EDITORS);
  revalidatePath("/marketing");
  redirect("/marketing");
}
