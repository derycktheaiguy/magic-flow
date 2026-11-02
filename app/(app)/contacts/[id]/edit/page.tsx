import { notFound } from "next/navigation";
import { ContactForm } from "@/components/crm/contact-form";
import { TrashButton } from "@/components/crm/record-buttons";
import { tenantQuery } from "@/lib/auth/session";
import { contactFormOptions, getContact } from "@/lib/crm/contacts";
import { contactName, CRM_EDITORS, isUuid } from "@/lib/crm/shared";
import { trashContactAction, updateContactAction } from "../../actions";

export const metadata = { title: "Edit contact" };

export default async function EditContactPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const data = await tenantQuery(async (tx) => {
    const contact = await getContact(tx, id);
    return contact && { contact, options: await contactFormOptions(tx) };
  }, CRM_EDITORS);
  if (!data) notFound();
  const { contact, options } = data;
  return (
    <div className="mx-auto grid max-w-3xl gap-5">
      <h1 className="text-2xl font-semibold tracking-tight">Edit {contactName(contact)}</h1>
      <ContactForm
        action={updateContactAction.bind(null, id)}
        values={{ ...contact, customFields: contact.customFields as Record<string, unknown> }}
        {...options}
        cancelHref={`/contacts/${id}`}
        submitLabel="Save changes"
      />
      <div className="border-t pt-5">
        <TrashButton action={trashContactAction.bind(null, id)} what="contact" />
      </div>
    </div>
  );
}
