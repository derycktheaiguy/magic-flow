import { asc, eq } from "drizzle-orm";
import { tenantQuery } from "@/lib/auth/session";
import { customFieldDefs, organizations } from "@/lib/db/schema";
import { CompanyForm } from "./company-form";

export const metadata = { title: "Company" };

export default async function CompanySettings() {
  const { org, defs } = await tenantQuery(
    async (tx) => {
      const [org] = await tx.select().from(organizations);
      const defs = await tx
        .select({ key: customFieldDefs.key, label: customFieldDefs.label, type: customFieldDefs.type, options: customFieldDefs.options, required: customFieldDefs.required })
        .from(customFieldDefs)
        .where(eq(customFieldDefs.entity, "organization"))
        .orderBy(asc(customFieldDefs.position), asc(customFieldDefs.label));
      return { org, defs };
    },
    ["owner", "admin"],
  );
  return (
    <CompanyForm
      org={{
        name: org.name,
        brandName: org.brandName ?? "",
        brandPrimaryHex: org.brandPrimaryHex ?? "",
        defaultTheme: org.defaultTheme,
        customFields: org.customFields as Record<string, unknown>,
      }}
      defs={defs}
    />
  );
}
