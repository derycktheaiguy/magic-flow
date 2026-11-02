"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import {
  FieldError,
  FormMessage,
  SubmitButton,
  type FormState,
} from "@/components/app/form-bits";
import { SelectField, TextField } from "@/components/crm/form-parts";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/native";

export type EventFormValues = {
  title: string;
  type: string;
  date: string;
  endDate: string;
  allDay: boolean;
  startTime: string;
  endTime: string;
  location: string;
  description: string;
  attendees: string[];
};

export function EventForm({
  action,
  values: initial,
  types,
  people,
  subjectLabel,
  cancelHref,
  submitLabel,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  values: EventFormValues;
  types: { value: string; label: string }[];
  people: { id: string; fullName: string }[];
  subjectLabel?: string | null;
  cancelHref: string;
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const sub = state?.values;
  const values: EventFormValues = sub
    ? {
        ...initial,
        ...Object.fromEntries(
          Object.entries(sub).filter(
            ([k, v]) => k in initial && typeof v === "string" && k !== "allDay",
          ),
        ),
        allDay: sub.allDay === "on",
        attendees: [sub.attendees ?? []].flat(),
      }
    : initial;
  const [allDay, setAllDay] = useState(values.allDay);
  // Remount after each rejected submit: selects only read defaultValue on mount.
  const version = useMemo(() => Math.random().toString(36), [state]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <form key={version} action={formAction} className="grid gap-6">
      <FormMessage state={state} />
      {subjectLabel && (
        <p className="text-sm text-muted-foreground">
          For{" "}
          <span className="font-medium text-foreground">{subjectLabel}</span>
        </p>
      )}
      <Card>
        <CardContent className="grid gap-4 pt-6 sm:grid-cols-2">
          <TextField
            name="title"
            title="What"
            state={state}
            defaultValue={values.title}
            placeholder="Roof inspection with the adjuster"
            autoComplete="off"
            required
            className="sm:col-span-2"
          />
          <SelectField
            name="type"
            title="Type"
            state={state}
            defaultValue={values.type}
            options={types}
          />
          <TextField
            name="location"
            title="Where"
            state={state}
            defaultValue={values.location}
            placeholder="Address or meeting link"
            autoComplete="off"
          />
          <TextField
            name="date"
            title="Date"
            type="date"
            state={state}
            defaultValue={values.date}
            required
          />
          <label className="flex items-center gap-2 self-end pb-2 text-sm font-medium">
            <input
              type="checkbox"
              name="allDay"
              value="on"
              checked={allDay}
              onChange={(e) => setAllDay(e.target.checked)}
              className="size-5 accent-[var(--primary)]"
            />
            All day
          </label>
          {allDay ? (
            <TextField
              name="endDate"
              title="Last day (for multi-day)"
              type="date"
              state={state}
              defaultValue={values.endDate}
            />
          ) : (
            <>
              <TextField
                name="startTime"
                title="Starts"
                type="time"
                state={state}
                defaultValue={values.startTime}
                step={900}
              />
              <TextField
                name="endTime"
                title="Ends"
                type="time"
                state={state}
                defaultValue={values.endTime}
                step={900}
              />
              <input type="hidden" name="endDate" value="" />
            </>
          )}
          <fieldset className="grid gap-2 sm:col-span-2">
            <legend className="mb-1 text-sm font-medium">
              Who&apos;s going
            </legend>
            <div className="flex flex-wrap gap-2">
              {people.map((p) => (
                <label
                  key={p.id}
                  className="flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/10"
                >
                  <input
                    type="checkbox"
                    name="attendees"
                    value={p.id}
                    defaultChecked={values.attendees.includes(p.id)}
                    className="size-4 accent-[var(--primary)]"
                  />
                  {p.fullName}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Nobody picked means just you.
            </p>
            <FieldError state={state} name="attendees" />
          </fieldset>
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor="description">Notes</Label>
            <Textarea
              id="description"
              name="description"
              rows={3}
              defaultValue={values.description}
              placeholder="Gate code, what to bring, who to ask for…"
            />
          </div>
        </CardContent>
      </Card>
      <div className="flex flex-wrap gap-3">
        <SubmitButton className="h-11 px-6">{submitLabel}</SubmitButton>
        <Link
          href={cancelHref}
          className={buttonVariants({ variant: "outline", size: "lg" })}
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}
