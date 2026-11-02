"use client";

import { useActionState, useState, useTransition } from "react";
import { FieldError, FormMessage, SubmitButton } from "@/components/app/form-bits";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native";
import { addUserAction, setUserActiveAction } from "../actions";

const ROLE_HELP: Record<string, string> = {
  owner: "Everything, including license and billing settings.",
  admin: "Everything except the license.",
  manager: "Runs jobs and boards, sees reports.",
  sales: "Works leads and deals.",
  field: "Sees assigned jobs and tasks, uploads photos.",
  viewer: "Read-only.",
};

export function AddUserForm({ canAddOwner }: { canAddOwner: boolean }) {
  const [state, action] = useActionState(addUserAction, undefined);
  const [role, setRole] = useState("sales");
  const roles = Object.keys(ROLE_HELP).filter((r) => canAddOwner || r !== "owner");
  return (
    <Card>
      <CardHeader>
        <CardTitle>Add a person</CardTitle>
        <CardDescription>Set a temporary password and share it with them. Email invites arrive with messaging in Phase 2.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={action} className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="fullName">Name</Label>
            <Input id="fullName" name="fullName" required />
            <FieldError state={state} name="fullName" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" name="email" type="email" required />
            <FieldError state={state} name="email" />
          </div>
          <div className="grid min-w-0 content-start gap-2">
            <Label htmlFor="role">Role</Label>
            <NativeSelect id="role" name="role" value={role} onChange={(e) => setRole(e.target.value)} className="capitalize">
              {roles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </NativeSelect>
            <p className="text-sm text-muted-foreground">{ROLE_HELP[role]}</p>
          </div>
          <div className="grid min-w-0 content-start gap-2">
            <Label htmlFor="password">Temporary password</Label>
            <Input id="password" name="password" type="text" autoComplete="off" minLength={12} required />
            <p className="text-sm text-muted-foreground">At least 12 characters. Ask them to change it after signing in.</p>
            <FieldError state={state} name="password" />
          </div>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <SubmitButton pendingText="Adding…">Add person</SubmitButton>
            <FormMessage state={state} />
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function ActiveToggle({ profileId, isActive }: { profileId: string; isActive: boolean }) {
  const [pending, start] = useTransition();
  return (
    <Button variant="outline" disabled={pending} onClick={() => start(() => setUserActiveAction(profileId, !isActive))}>
      {isActive ? "Deactivate" : "Reactivate"}
    </Button>
  );
}
