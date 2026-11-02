import { notFound } from "next/navigation";
import { TrashButton } from "@/components/crm/record-buttons";
import { PropertyForm } from "@/components/properties/property-form";
import { tenantQuery } from "@/lib/auth/session";
import { contactPicker } from "@/lib/boards/deals";
import { CRM_EDITORS, isUuid } from "@/lib/crm/shared";
import {
  getProperty,
  PROPERTY_LABELS,
  PROPERTY_TYPES,
  propertyLabel,
} from "@/lib/properties/properties";
import { trashPropertyAction, updatePropertyAction } from "../../actions";

export const metadata = { title: "Edit property" };

export default async function EditPropertyPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const data = await tenantQuery(async (tx) => {
    const p = await getProperty(tx, id);
    return p && { p, contacts: await contactPicker(tx) };
  }, CRM_EDITORS);
  if (!data) notFound();
  const { p, contacts } = data;
  return (
    <div className="mx-auto grid max-w-3xl gap-5">
      <h1 className="text-2xl font-semibold tracking-tight">
        Edit {propertyLabel(p)}
      </h1>
      <PropertyForm
        action={updatePropertyAction.bind(null, id)}
        values={{
          contactId: p.contactId,
          name: p.name,
          type: p.type,
          neighborhood: p.neighborhood,
          yearBuilt: p.yearBuilt ? String(p.yearBuilt) : null,
          accessNotes: p.accessNotes,
          notes: p.notes,
          address: p.address,
        }}
        contacts={contacts}
        types={PROPERTY_TYPES.map((t) => ({
          value: t,
          label: PROPERTY_LABELS[t],
        }))}
        cancelHref={`/properties/${id}`}
        submitLabel="Save changes"
      />
      <div className="border-t pt-5">
        <TrashButton
          action={trashPropertyAction.bind(null, id, p.contactId)}
          what="property"
        />
      </div>
    </div>
  );
}
