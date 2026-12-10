import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";

export const metadata = { title: "No access" };

export default async function NoAccess({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const setup = error === "Setup" || error === "Configuration";
  return (
    <>
      <header className="site-header"><div className="site-header-inner"><Brand /><ThemeToggle /></div></header>
      <main className="center-page" id="main">
        <section className="panel access-panel">
          <span className="square-icon blue-icon"><LockKeyhole size={25} aria-hidden /></span>
          <h1>{setup ? "Sign-in needs setup" : "No access"}</h1>
          <p>{setup ? "Configure Google sign-in using the project README, then try again."
            : "Use a verified Google account on the Rizurf team allowlist. Ask your admin to grant access if needed."}</p>
          <Link href="/" className="button primary">Back to sign-in</Link>
        </section>
      </main>
    </>
  );
}
