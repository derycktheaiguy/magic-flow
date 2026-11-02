import { CompanyForm } from "@/components/crm/company-form";
import { EMPTY_COMPANY } from "@/components/crm/form-values";
import { tenantQuery } from "@/lib/auth/session";
import { companyFormOptions } from "@/lib/crm/companies";
import { CRM_EDITORS } from "@/lib/crm/shared";
import { createCompanyAction } from "../actions";

export const metadata = { title: "New company" };

export default async function NewCompanyPage() {
  const options = await tenantQuery((tx) => companyFormOptions(tx), CRM_EDITORS);
  return (
    <div className="mx-auto grid max-w-3xl gap-5">
      <h1 className="text-2xl font-semibold tracking-tight">New company</h1>
      <CompanyForm action={createCompanyAction} values={EMPTY_COMPANY} {...options} cancelHref="/companies" submitLabel="Create company" />
    </div>
  );
}
