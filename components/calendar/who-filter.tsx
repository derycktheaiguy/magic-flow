"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { NativeSelect } from "@/components/ui/native";

// Shows one person's calendar or everyone's; keeps the view and date.
export function WhoFilter({
  people,
  value,
}: {
  people: { id: string; fullName: string }[];
  value: string;
}) {
  const router = useRouter();
  const sp = useSearchParams();
  return (
    <NativeSelect
      aria-label="Whose calendar"
      value={value}
      onChange={(e) => {
        const u = new URLSearchParams(sp);
        if (e.target.value) u.set("who", e.target.value);
        else u.delete("who");
        router.push(`/calendar?${u}`);
      }}
      className="h-10 w-auto"
    >
      <option value="">Everyone</option>
      {people.map((p) => (
        <option key={p.id} value={p.id}>
          {p.fullName}
        </option>
      ))}
    </NativeSelect>
  );
}
