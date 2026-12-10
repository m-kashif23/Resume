import { redirect } from "next/navigation";
import { cache } from "react";
import { auth, oauthConfigured } from "@/auth";
import { AppError } from "./errors";
import { roleForEmail } from "./team-access";

export type Viewer = { email: string; name: string; role: "admin" | "team" };

export const getViewer = cache(async (): Promise<Viewer | null> => {
  if (!oauthConfigured()) return null;
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  const role = await roleForEmail(email);
  if (!email || !role) return null;
  return { email, role, name: session?.user?.name?.trim() || email.split("@")[0] };
});

export async function pageViewer() {
  const viewer = await getViewer();
  if (!viewer) redirect("/");
  return viewer;
}

export function requireSameOrigin(request: Request, url = request.url) {
  const origin = request.headers.get("origin");
  if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== new URL(url).origin)) {
    throw new AppError(403, "Open Rizurf Hiring in its own tab and try again.");
  }
}

export async function requireViewer(request: Request, adminOnly = false) {
  const viewer = await getViewer();
  if (!viewer) throw new AppError(401, "Sign in with an approved Google account.");
  if (adminOnly && viewer.role !== "admin") throw new AppError(403, "Only the owner can perform this action.");
  if (request.method !== "GET" && request.method !== "HEAD") {
    requireSameOrigin(request, process.env.NEXTAUTH_URL || request.url);
  }
  return viewer;
}
