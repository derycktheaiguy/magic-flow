import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth/session";
import { sectionsFor } from "@/lib/settings/sections";

export const metadata = { title: "Settings" };

export default async function SettingsIndex() {
  const s = await requireSession();
  redirect(`/settings/${sectionsFor(s.role)[0]?.id ?? "notifications"}`);
}
