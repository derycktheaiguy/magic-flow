import { eq } from "drizzle-orm";
import { CalendarDays, FolderKanban, HardHat } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { tenantQuery } from "@/lib/auth/session";
import { profiles } from "@/lib/db/schema";

export const metadata = { title: "Dashboard" };

const COMING = [
  { icon: FolderKanban, title: "Boards", text: "Sales, production and billing boards you drag jobs across." },
  { icon: HardHat, title: "Jobs", text: "Phases, tasks, documents and photos for every job." },
  { icon: CalendarDays, title: "Calendar", text: "Site visits, crews, inspections and deliveries." },
];

export default async function Dashboard() {
  const { name, role } = await tenantQuery(async (tx, s) => {
    const [me] = await tx.select({ name: profiles.fullName }).from(profiles).where(eq(profiles.id, s.profileId));
    return { name: me.name.split(" ")[0], role: s.role };
  });
  return (
    <div className="mx-auto grid max-w-6xl gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Welcome, {name}</h1>
        <p className="text-muted-foreground">Your workspace is set up. Here is what comes next.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {COMING.map(({ icon: Icon, title, text }) => (
          <Card key={title}>
            <CardHeader>
              <span className="mb-2 grid size-10 place-items-center rounded-lg bg-accent text-accent-foreground">
                <Icon className="size-5" />
              </span>
              <CardTitle>{title}</CardTitle>
              <CardDescription>{text}</CardDescription>
            </CardHeader>
            <CardContent>
              <span className="text-sm font-medium text-muted-foreground">Arrives in Phase 1</span>
            </CardContent>
          </Card>
        ))}
      </div>
      {(role === "owner" || role === "admin") && (
        <Card>
          <CardHeader>
            <CardTitle>Make it yours</CardTitle>
            <CardDescription>Set your company details, pick a theme, add your team and your own fields.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Link href="/settings/company" className={buttonVariants()}>Company and theme</Link>
            <Link href="/settings/users" className={buttonVariants({ variant: "outline" })}>Add your team</Link>
            <Link href="/settings/fields" className={buttonVariants({ variant: "outline" })}>Custom fields</Link>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
