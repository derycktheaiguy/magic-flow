import { Download } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { tenantQuery } from "@/lib/auth/session";
import { recentImports } from "@/lib/data/contacts-import";
import { dateTime } from "@/lib/format";
import { UploadForm } from "./data-forms";

export const metadata = { title: "Data" };

const STATUS: Record<string, string> = { uploaded: "Needs review", mapped: "Needs review", running: "Running", done: "Imported", failed: "Failed", rolled_back: "Undone" };
const EXPORTS = [
  { entity: "contacts", label: "Contacts" },
  { entity: "companies", label: "Companies" },
  { entity: "deals", label: "Deals" },
  { entity: "jobs", label: "Jobs" },
];

export default async function DataSettings() {
  const imports = await tenantQuery((tx) => recentImports(tx), ["owner", "admin"]);
  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Import contacts</CardTitle>
          <CardDescription>
            Bring your clients over from JobNimbus, a spreadsheet or another CRM. Export them there as CSV, upload the file here, check how the columns match, and
            preview before anything is saved. Duplicates are caught, and an import can be undone.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5">
          <UploadForm />
          {imports.length > 0 && (
            <ul className="divide-y rounded-lg border">
              {imports.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <Link href={`/settings/data/import/${i.id}`} className="block truncate font-medium hover:underline">
                      {i.fileName}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {dateTime(i.createdAt)} · {i.rowsTotal.toLocaleString()} rows
                      {i.status === "done" && ` · ${i.rowsCreated} added, ${i.rowsUpdated} updated, ${i.rowsSkipped} skipped, ${i.rowsFailed} with problems`}
                    </p>
                  </div>
                  <Badge variant={i.status === "done" ? "default" : "secondary"}>{STATUS[i.status]}</Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Export</CardTitle>
          <CardDescription>Download everything of one kind as a CSV that opens in Excel or Google Sheets. Your data is always yours to take.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {EXPORTS.map((e) => (
            <a key={e.entity} href={`/api/exports/${e.entity}`} className={buttonVariants({ variant: "outline" })}>
              <Download /> {e.label}
            </a>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Full backup</CardTitle>
          <CardDescription>One download with every record and file, restorable into a fresh install. Arrives with the installer.</CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
