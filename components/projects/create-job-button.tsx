"use client";

import { HardHat } from "lucide-react";
import { useState, useTransition } from "react";
import { createJobFromDealAction } from "@/app/(app)/jobs/actions";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native";

// Turns a won deal into a job: pick the trade so the job starts with the right phases.
export function CreateJobButton({ dealId, types }: { dealId: string; types: { value: string; label: string }[] }) {
  const [type, setType] = useState("other");
  const [pending, start] = useTransition();
  return (
    <div className="flex items-center gap-2">
      <NativeSelect aria-label="Job type" value={type} onChange={(e) => setType(e.target.value)} className="h-11 w-auto">
        {types.map((t) => (
          <option key={t.value} value={t.value}>
            {t.label}
          </option>
        ))}
      </NativeSelect>
      <Button size="lg" disabled={pending} onClick={() => start(() => createJobFromDealAction(dealId, type))}>
        <HardHat /> {pending ? "Creating…" : "Create job"}
      </Button>
    </div>
  );
}
