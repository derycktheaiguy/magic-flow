import { eq } from "drizzle-orm";
import { AppShell } from "@/components/app/app-shell";
import { RegisterServiceWorker } from "@/components/app/register-sw";
import { tenantQuery } from "@/lib/auth/session";
import { organizations, profiles } from "@/lib/db/schema";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { me, org } = await tenantQuery(async (tx, s) => {
    const [me] = await tx
      .select({ fullName: profiles.fullName, email: profiles.email, role: profiles.role, themeOverride: profiles.themeOverride, navLayout: profiles.navLayout })
      .from(profiles)
      .where(eq(profiles.id, s.profileId));
    const [org] = await tx
      .select({ name: organizations.name, brandName: organizations.brandName, defaultTheme: organizations.defaultTheme })
      .from(organizations);
    return { me, org };
  });
  return (
    <AppShell
      user={{ name: me.fullName, email: me.email, role: me.role, themeOverride: me.themeOverride }}
      orgName={org.brandName || org.name}
      orgTheme={org.defaultTheme}
      navLayout={me.navLayout}
    >
      <RegisterServiceWorker />
      {children}
    </AppShell>
  );
}
