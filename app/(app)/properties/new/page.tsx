import { PropertyForm } from "@/components/properties/property-form";
import { tenantQuery } from "@/lib/auth/session";
import { contactPicker } from "@/lib/boards/deals";
import { CRM_EDITORS } from "@/lib/crm/shared";
import { PROPERTY_LABELS, PROPERTY_TYPES } from "@/lib/properties/properties";
import { createPropertyAction } from "../actions";

export const metadata = { title: "New property" };

export default async function NewPropertyPage({
  searchParams,
}: {
  searchParams: Promise<{ contact?: string }>;
}) {
  const sp = await searchParams;
  const contacts = await tenantQuery((tx) => contactPicker(tx), CRM_EDITORS);
  const contactId = contacts.some((c) => c.id === sp.contact)
    ? sp.contact!
    : null;
  return (
    <div className="mx-auto grid max-w-3xl gap-5">
      <h1 className="text-2xl font-semibold tracking-tight">New property</h1>
      <PropertyForm
        action={createPropertyAction}
        values={{
          contactId,
          name: null,
          type: "single_family",
          neighborhood: null,
          yearBuilt: null,
          accessNotes: null,
          notes: null,
          address: {},
        }}
        contacts={contacts}
        types={PROPERTY_TYPES.map((t) => ({
          value: t,
          label: PROPERTY_LABELS[t],
        }))}
        cancelHref={contactId ? `/contacts/${contactId}` : "/contacts"}
        submitLabel="Save property"
      />
    </div>
  );
}
