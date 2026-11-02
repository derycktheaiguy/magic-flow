import * as React from "react";
import { cn } from "@/lib/utils";

// Native select and textarea styled to match Input. Native controls keep the
// phone's own pickers, which crews find easier than custom dropdowns.
const field =
  "w-full min-w-0 rounded-lg border border-input bg-transparent text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30";

export function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return <select data-slot="select" className={cn(field, "h-10 px-2.5", className)} {...props} />;
}

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return <textarea data-slot="textarea" className={cn(field, "px-2.5 py-2 placeholder:text-muted-foreground", className)} {...props} />;
}
