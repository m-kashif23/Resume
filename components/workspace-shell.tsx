"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, House, LogOut, Mic, ShieldCheck, Users } from "lucide-react";
import type { Viewer } from "@/lib/access";
import { logout } from "@/app/actions";
import { Brand } from "./brand";
import { ManageAccess } from "./manage-access";
import { ThemeToggle } from "./theme-toggle";
import { Avatar } from "./ui";
import { useVoice, VoiceWorkspace } from "./voice-workspace";

const links = [
  { title: "Home", href: "/dashboard" },
  { title: "Candidates", href: "/candidates" },
];

function Navigation({ viewer }: { viewer: Viewer }) {
  const pathname = usePathname();
  const { openVoice } = useVoice();
  const account = useRef<HTMLDetailsElement>(null);
  const [managingAccess, setManagingAccess] = useState(false);
  const current = (href: string) => pathname === href || pathname.startsWith(href + "/");
  return (
    <>
      <header className="site-header workspace-header">
        <div className="site-header-inner workspace-header-inner">
          <Brand href="/dashboard" />
          <nav className="desktop-nav" aria-label="Main navigation">
            {links.map(({ href, title }) => <Link key={href} href={href} aria-current={current(href) ? "page" : undefined}>{title}</Link>)}
          </nav>
          <div className="header-actions">
            <ThemeToggle />
            <details className="account" ref={account}>
              <summary className="account-button" aria-label="Account menu">
                <Avatar name={viewer.name} /><ChevronDown size={15} aria-hidden />
              </summary>
              <div className="account-menu">
                <strong>{viewer.name}</strong><small>{viewer.email}</small>
                <span className="account-role">{viewer.role === "admin" ? "Admin" : "Team member"}</span>
                <div className="account-menu-actions">
                  {viewer.role === "admin" && <button type="button" className="button tertiary" onClick={() => {
                    if (account.current) account.current.open = false;
                    setManagingAccess(true);
                  }}><ShieldCheck size={17} aria-hidden /> Manage Access</button>}
                  <form action={logout}><button className="button tertiary"><LogOut size={16} aria-hidden /> Sign out</button></form>
                </div>
              </div>
            </details>
          </div>
        </div>
      </header>
      <nav className="mobile-nav" aria-label="Main navigation">
        <Link href="/dashboard" aria-current={current("/dashboard") ? "page" : undefined}><House size={22} aria-hidden />Home</Link>
        <button type="button" className="mobile-record" onClick={() => openVoice()}><span><Mic size={20} aria-hidden /></span>Record</button>
        <Link href="/candidates" aria-current={current("/candidates") ? "page" : undefined}><Users size={22} aria-hidden />Candidates</Link>
      </nav>
      {managingAccess && viewer.role === "admin" && <ManageAccess close={() => setManagingAccess(false)} />}
    </>
  );
}

export function WorkspaceShell({ children, viewer }: { children: React.ReactNode; viewer: Viewer }) {
  useEffect(() => {
    if (viewer.role !== "team") return;
    const controller = new AbortController();
    let checking = false;
    const check = async () => {
      if (document.hidden || checking) return;
      checking = true;
      try {
        const response = await fetch("/api/workspace-access", { cache: "no-store", signal: controller.signal });
        if (!controller.signal.aborted && response.status === 401) window.location.replace("/no-access?error=AccessDenied");
      } catch { /* Check again when the connection returns. */ }
      finally { checking = false; }
    };
    void check();
    const interval = window.setInterval(check, 15_000);
    window.addEventListener("focus", check);
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      window.removeEventListener("focus", check);
      window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [viewer.email, viewer.role]);
  return <VoiceWorkspace><Navigation viewer={viewer} /><main id="main" className="workspace-main">{children}</main></VoiceWorkspace>;
}
