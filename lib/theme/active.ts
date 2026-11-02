import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { organizations, profiles } from "@/lib/db/schema";
import { withTenant } from "@/lib/db/tenant";
import { getSession } from "@/lib/auth/session";
import { DEFAULT_THEME, isThemeId, readableOn, type ThemeId } from "./themes";

export type ActiveTheme = { theme: ThemeId; brandPrimary: string | null; brandPrimaryText: string | null };

// The user's own choice wins, then the organization default, then blue. A
// client brand color replaces the primary only when text stays readable on it.
export async function getActiveTheme(): Promise<ActiveTheme> {
  const session = await getSession();
  if (!session) return { theme: DEFAULT_THEME, brandPrimary: null, brandPrimaryText: null };
  return withTenant(db, session, async (tx) => {
    const [row] = await tx
      .select({ override: profiles.themeOverride, orgTheme: organizations.defaultTheme, brand: organizations.brandPrimaryHex })
      .from(profiles)
      .innerJoin(organizations, eq(organizations.id, profiles.organizationId))
      .where(eq(profiles.id, session.profileId));
    const theme = row?.override ?? row?.orgTheme;
    const brand = row?.brand && /^#[0-9a-f]{6}$/i.test(row.brand) ? row.brand : null;
    const text = brand ? readableOn(brand) : null;
    return {
      theme: isThemeId(theme) ? theme : DEFAULT_THEME,
      brandPrimary: text ? brand : null,
      brandPrimaryText: text,
    };
  });
}
