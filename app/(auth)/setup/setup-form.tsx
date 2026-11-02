"use client";

import { useActionState } from "react";
import { FieldError, FormMessage, SubmitButton } from "@/components/app/form-bits";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { setupAction } from "../actions";

export function SetupForm() {
  const [state, action] = useActionState(setupAction, undefined);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Set up your company</CardTitle>
        <CardDescription>This creates your company and your owner account. It only runs once.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="grid gap-4">
          <FormMessage state={state} />
          <div className="grid gap-2">
            <Label htmlFor="company">Company name</Label>
            <Input id="company" name="company" autoComplete="organization" required />
            <FieldError state={state} name="company" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="fullName">Your name</Label>
            <Input id="fullName" name="fullName" autoComplete="name" required />
            <FieldError state={state} name="fullName" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" name="email" type="email" autoComplete="email" required />
            <FieldError state={state} name="email" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="password">Password</Label>
            <Input id="password" name="password" type="password" autoComplete="new-password" minLength={12} required />
            <p className="text-sm text-muted-foreground">At least 12 characters.</p>
            <FieldError state={state} name="password" />
          </div>
          <SubmitButton className="mt-2 h-11 w-full" pendingText="Setting up…">
            Create company
          </SubmitButton>
        </form>
      </CardContent>
    </Card>
  );
}
