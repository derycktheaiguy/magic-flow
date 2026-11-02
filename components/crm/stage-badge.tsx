import { Badge } from "@/components/ui/badge";
import { label } from "@/lib/crm/shared";

const VARIANT: Record<string, "default" | "secondary" | "outline" | "destructive"> = {
  new: "outline",
  contacted: "secondary",
  qualified: "secondary",
  estimating: "secondary",
  proposal: "secondary",
  won: "default",
  lost: "destructive",
  dormant: "outline",
};

export function StageBadge({ stage }: { stage: string }) {
  return <Badge variant={VARIANT[stage] ?? "outline"}>{label(stage)}</Badge>;
}

export function TagList({ tags }: { tags: string[] }) {
  if (!tags.length) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {tags.map((t) => (
        <Badge key={t} variant="outline" className="font-normal">
          {t}
        </Badge>
      ))}
    </span>
  );
}
