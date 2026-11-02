import { asc } from "drizzle-orm";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { tenantQuery } from "@/lib/auth/session";
import { customFieldDefs } from "@/lib/db/schema";
import { ManifestForm, RemoveFieldButton } from "./fields-forms";

export const metadata = { title: "Fields and records" };

export default async function FieldsSettings() {
  const defs = await tenantQuery(
    (tx) => tx.select().from(customFieldDefs).orderBy(asc(customFieldDefs.entity), asc(customFieldDefs.position)),
    ["owner", "admin"],
  );
  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Custom fields</CardTitle>
          <CardDescription>Extra fields on your records. Company fields show on Settings › Company; the rest appear as their records arrive in Phase 1.</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {defs.length === 0 ? (
            <p className="px-6 pb-6 text-sm text-muted-foreground">No custom fields yet. Install a manifest below.</p>
          ) : (
            <ul className="divide-y">
              {defs.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-3 px-6 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{d.label}</p>
                    <p className="font-mono text-xs text-muted-foreground">{d.entity}.{d.key}</p>
                  </div>
                  <Badge variant="secondary">{d.type.replace("_", " ")}</Badge>
                  {d.required && <Badge variant="outline">Required</Badge>}
                  <RemoveFieldButton id={d.id} label={d.label} />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <ManifestForm />
    </div>
  );
}
