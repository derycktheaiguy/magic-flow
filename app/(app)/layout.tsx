import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { AssistantProvider } from "@/components/ai/assistant-panel";
import { AppShell } from "@/components/app/app-shell";
import { RegisterServiceWorker } from "@/components/app/register-sw";
import { SUGGESTIONS } from "@/lib/ai/assistant";
import { ASSISTANT_COOKIE } from "@/lib/ai/panel-cookie";
import { tenantQuery } from "@/lib/auth/session";
import { organizations, profiles } from "@/lib/db/schema";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { me, org, profileId } = await tenantQuery(async (tx, s) => {
    const [me] = await tx
      .select({ fullName: profiles.fullName, email: profiles.email, role: profiles.role, themeOverride: profiles.themeOverride, navLayout: profiles.navLayout })
      .from(profiles)
      .where(eq(profiles.id, s.profileId));
    const [org] = await tx
      .select({ name: organizations.name, brandName: organizations.brandName, defaultTheme: organizations.defaultTheme })
      .from(organizations);
    return { me, org, profileId: s.profileId };
  });
  const assistantOpen = (await cookies()).get(ASSISTANT_COOKIE)?.value === profileId;
  return (
    <AssistantProvider userKey={profileId} initialOpen={assistantOpen} suggestions={SUGGESTIONS}>
      <AppShell
        user={{ name: me.fullName, email: me.email, role: me.role, themeOverride: me.themeOverride }}
        orgName={org.brandName || org.name}
        orgTheme={org.defaultTheme}
        navLayout={me.navLayout}
      >
        <RegisterServiceWorker />
        {children}
      </AppShell>
    </AssistantProvider>
  );
}
