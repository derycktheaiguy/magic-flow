import { notFound, redirect } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth/session";
import { findSection } from "@/lib/settings/sections";

// Sections whose engines ship in a later phase. Implemented sections have their
// own folders and take precedence over this route.
export default async function UpcomingSection({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const s = findSection(section);
  if (!s) notFound();
  const session = await requireSession();
  if (!s.roles.includes(session.role)) redirect("/settings");
  return (
    <Card>
      <CardHeader>
        <CardTitle>{s.label}</CardTitle>
        <CardDescription>{s.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">This section arrives in Phase {s.phase}.</p>
      </CardContent>
    </Card>
  );
}
