import { redirect } from "next/navigation";
import { auth, oauthConfigured, roleForEmail } from "@/auth";
import { AppError } from "./errors";

export type Viewer = { email: string; name: string; role: "admin" | "team" };

export async function getViewer(): Promise<Viewer | null> {
  if (!oauthConfigured()) return null;
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  const role = roleForEmail(email);
  if (!email || !role) return null;
  return { email, role, name: session?.user?.name?.trim() || email.split("@")[0] };
}

export async function pageViewer() {
  const viewer = await getViewer();
  if (!viewer) redirect("/");
  return viewer;
}

export async function requireViewer(request: Request, adminOnly = false) {
  const viewer = await getViewer();
  if (!viewer) throw new AppError(401, "Sign in with an approved Google account.");
  if (adminOnly && viewer.role !== "admin") throw new AppError(403, "Only the admin can delete candidates.");
  if (request.method !== "GET" && request.method !== "HEAD") {
    const origin = request.headers.get("origin");
    const expected = new URL(process.env.NEXTAUTH_URL || request.url).origin;
    if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && origin !== expected)) {
      throw new AppError(403, "Open Rizurf Hiring in its own tab and try again.");
    }
  }
  return viewer;
}
