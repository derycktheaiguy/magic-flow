import { redirect } from "next/navigation";
import { installIsEmpty } from "@/lib/auth/session";
import { SetupForm } from "./setup-form";

export const metadata = { title: "Set up" };

export default async function SetupPage() {
  if (!(await installIsEmpty())) redirect("/login");
  return <SetupForm />;
}
