import { requireSession } from "@/lib/auth/session";
import { sectionsFor } from "@/lib/settings/sections";
import { SettingsNav } from "./settings-nav";


export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  const sections = sectionsFor(session.role).map(({ id, label, group, phase }) => ({ id, label, group, phase }));
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">Settings</h1>
      <div className="grid gap-6 md:grid-cols-[15rem_1fr]">
        <SettingsNav sections={sections} />
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
