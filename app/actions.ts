"use server";

import { redirect } from "next/navigation";
import { oauthConfigured, signIn, signOut } from "@/auth";

export async function login() {
  if (!oauthConfigured()) redirect("/no-access?error=Setup");
  await signIn("google", { redirectTo: "/dashboard" });
}

export async function logout() {
  await signOut({ redirectTo: "/" });
}
