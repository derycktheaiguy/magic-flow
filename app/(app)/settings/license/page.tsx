import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { tenantQuery } from "@/lib/auth/session";
import { appSettings } from "@/lib/db/schema";
import { checkLicense } from "@/lib/license/license";
import { LicenseForm } from "./license-form";

export const metadata = { title: "License and updates" };

export default async function LicenseSettings() {
  const row = await tenantQuery(async (tx) => (await tx.select().from(appSettings))[0], ["owner"]);
  const status = checkLicense(row?.license ?? null);
  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-3">
            License
            {status.state === "valid" ? (
              <Badge>{status.payload.edition}</Badge>
            ) : (
              <Badge variant="destructive">{status.state === "missing" ? "Not installed" : "Invalid"}</Badge>
            )}
          </CardTitle>
          <CardDescription>Your copy of Magic Flow keeps running whatever this says. The license controls updates.</CardDescription>
        </CardHeader>
        <CardContent>
          {status.state === "valid" ? (
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div><dt className="text-muted-foreground">Licensed to</dt><dd className="font-medium">{status.payload.licensee}</dd></div>
              <div><dt className="text-muted-foreground">Issued</dt><dd className="font-medium">{status.payload.issued_at}</dd></div>
              <div>
                <dt className="text-muted-foreground">Updates included until</dt>
                <dd className="font-medium">
                  {status.payload.update_until}{" "}
                  {!status.updatesActive && <Badge variant="outline" className="ml-1">Renew to get updates</Badge>}
                </dd>
              </div>
              <div><dt className="text-muted-foreground">Version</dt><dd className="font-medium">{row?.coreVersion ?? "0.0.0"}</dd></div>
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">
              {status.state === "invalid" ? status.reason : "Paste the license file you received with your purchase."}
            </p>
          )}
        </CardContent>
      </Card>
      <LicenseForm />
    </div>
  );
}
