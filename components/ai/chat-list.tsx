import { MessageSquarePlus } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

export function ChatList({
  items,
  current,
}: {
  items: { id: string; title: string; updatedAt: Date }[];
  current?: string;
}) {
  return (
    <nav aria-label="Your chats" className="grid h-fit gap-2">
      <Link
        href="/assistant"
        className={buttonVariants({ variant: "outline" })}
      >
        <MessageSquarePlus /> New chat
      </Link>
      <ul className="grid gap-1">
        {items.map((c) => (
          <li key={c.id}>
            <Link
              href={`/assistant/${c.id}`}
              aria-current={c.id === current ? "page" : undefined}
              className={cn(
                "block rounded-lg px-3 py-2 text-sm hover:bg-accent",
                c.id === current && "bg-accent font-medium",
              )}
            >
              <span className="block truncate">{c.title}</span>
              <span className="text-xs text-muted-foreground">
                {timeAgo(c.updatedAt)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
