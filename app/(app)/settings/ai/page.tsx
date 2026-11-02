import { Brain } from "lucide-react";
import Link from "next/link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { listProviders } from "@/lib/ai/configs";
import { AI_PROVIDERS } from "@/lib/ai/providers";
import { tenantQuery } from "@/lib/auth/session";
import { ProviderForm, ProviderRow } from "./ai-forms";

export const metadata = { title: "AI" };

export default async function AiSettings() {
  const providers = await tenantQuery(
    (tx) => listProviders(tx),
    ["owner", "admin"],
  );
  const presets = Object.entries(AI_PROVIDERS).map(([key, p]) => ({
    key,
    label: p.label,
    baseUrl: p.baseUrl,
    needsKey: p.needsKey,
  }));
  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>AI models</CardTitle>
          <CardDescription>
            Magic Flow uses your own AI: a free model running on your computer
            or server (Ollama), or your own key from a provider. You pay the
            provider directly, your data goes only where you send it, and you
            can switch any time without changing anything else.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {providers.length === 0 ? (
            <p className="px-6 pb-6 text-sm text-muted-foreground">
              None yet. Add one below, then press Test.
            </p>
          ) : (
            <ul className="divide-y border-t">
              {providers.map((p) => (
                <ProviderRow key={p.id} p={p} presets={presets} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div className="grid gap-1.5">
            <CardTitle>Memory</CardTitle>
            <CardDescription>
              What the assistant learned from your notes, to review and correct.
            </CardDescription>
          </div>
          <Link
            href="/settings/ai/memory"
            className="inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-medium hover:bg-muted"
          >
            <Brain className="size-4" /> Open memory
          </Link>
        </CardHeader>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Add a provider</CardTitle>
          <CardDescription>
            Add one for chat. Add an embedding model too for memory and search
            (with Ollama, nomic-embed-text works well).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ProviderForm presets={presets} />
        </CardContent>
      </Card>
    </div>
  );
}
