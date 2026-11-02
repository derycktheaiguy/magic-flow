import { asc } from "drizzle-orm";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { tenantQuery } from "@/lib/auth/session";
import { profiles } from "@/lib/db/schema";
import { AddUserForm, ActiveToggle } from "./user-forms";

export const metadata = { title: "Users and roles" };

export default async function UsersSettings() {
  const { people, me } = await tenantQuery(
    async (tx, s) => ({
      people: await tx
        .select({ id: profiles.id, name: profiles.fullName, email: profiles.email, role: profiles.role, isActive: profiles.isActive, lastSeenAt: profiles.lastSeenAt })
        .from(profiles)
        .orderBy(asc(profiles.fullName)),
      me: s,
    }),
    ["owner", "admin"],
  );
  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>People</CardTitle>
          <CardDescription>{people.length} {people.length === 1 ? "person" : "people"} in your company.</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <ul className="divide-y">
            {people.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-6 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{p.name}</p>
                  <p className="truncate text-sm text-muted-foreground">{p.email}</p>
                </div>
                <Badge variant="secondary" className="capitalize">{p.role}</Badge>
                {!p.isActive && <Badge variant="outline">Deactivated</Badge>}
                {p.id !== me.profileId && (p.role !== "owner" || me.role === "owner") && (
                  <ActiveToggle profileId={p.id} isActive={p.isActive} />
                )}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <AddUserForm canAddOwner={me.role === "owner"} />
    </div>
  );
}
