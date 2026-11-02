import { ContactForm } from "@/components/crm/contact-form";
import { EMPTY_CONTACT } from "@/components/crm/form-values";
import { tenantQuery } from "@/lib/auth/session";
import { contactFormOptions } from "@/lib/crm/contacts";
import { CRM_EDITORS } from "@/lib/crm/shared";
import { createContactAction } from "../actions";

export const metadata = { title: "New contact" };

export default async function NewContactPage({ searchParams }: { searchParams: Promise<{ company?: string }> }) {
  const { company } = await searchParams;
  const options = await tenantQuery((tx) => contactFormOptions(tx), CRM_EDITORS);
  const companyId = options.companies.some((c) => c.id === company) ? company! : null;
  return (
    <div className="mx-auto grid max-w-3xl gap-5">
      <h1 className="text-2xl font-semibold tracking-tight">New contact</h1>
      <ContactForm
        action={createContactAction}
        values={{ ...EMPTY_CONTACT, companyId }}
        {...options}
        cancelHref={companyId ? `/companies/${companyId}` : "/contacts"}
        submitLabel="Create contact"
      />
    </div>
  );
}
