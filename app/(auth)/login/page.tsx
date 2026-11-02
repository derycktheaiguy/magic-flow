import { redirect } from "next/navigation";
import { getSession, installIsEmpty } from "@/lib/auth/session";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage() {
  if (await installIsEmpty()) redirect("/setup");
  if (await getSession()) redirect("/");
  return <LoginForm />;
}
