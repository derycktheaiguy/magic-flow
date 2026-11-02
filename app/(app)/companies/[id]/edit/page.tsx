import { notFound } from "next/navigation";
import { CompanyForm } from "@/components/crm/company-form";
import { TrashButton } from "@/components/crm/record-buttons";
import { tenantQuery } from "@/lib/auth/session";
import { companyFormOptions, getCompany } from "@/lib/crm/companies";
import { CRM_EDITORS, isUuid } from "@/lib/crm/shared";
import { trashCompanyAction, updateCompanyAction } from "../../actions";

export const metadata = { title: "Edit company" };

export default async function EditCompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const data = await tenantQuery(async (tx) => {
    const company = await getCompany(tx, id);
    return company && { company, options: await companyFormOptions(tx) };
  }, CRM_EDITORS);
  if (!data) notFound();
  const { company, options } = data;
  return (
    <div className="mx-auto grid max-w-3xl gap-5">
      <h1 className="text-2xl font-semibold tracking-tight">Edit {company.name}</h1>
      <CompanyForm
        action={updateCompanyAction.bind(null, id)}
        values={{ ...company, customFields: company.customFields as Record<string, unknown> }}
        {...options}
        cancelHref={`/companies/${id}`}
        submitLabel="Save changes"
      />
      <div className="border-t pt-5">
        <TrashButton action={trashCompanyAction.bind(null, id)} what="company" />
      </div>
    </div>
  );
}
