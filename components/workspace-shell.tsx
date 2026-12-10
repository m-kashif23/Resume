"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, House, LogOut, Mic, Upload, Users } from "lucide-react";
import type { Viewer } from "@/lib/access";
import { logout } from "@/app/actions";
import { Brand } from "./brand";
import { ThemeToggle } from "./theme-toggle";
import { Avatar } from "./ui";
import { useVoice, VoiceWorkspace } from "./voice-workspace";

const links = [
  { title: "Home", href: "/dashboard", icon: House },
  { title: "Upload", href: "/upload", icon: Upload },
  { title: "Candidates", href: "/candidates", icon: Users },
];

function Navigation({ viewer }: { viewer: Viewer }) {
  const pathname = usePathname();
  const { openVoice } = useVoice();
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
            <details className="account">
              <summary className="account-button" aria-label="Account menu">
                <Avatar name={viewer.name} /><ChevronDown size={15} aria-hidden />
              </summary>
              <div className="account-menu">
                <strong>{viewer.name}</strong><small>{viewer.email}</small>
                <span className="account-role">{viewer.role === "admin" ? "Admin" : "Team member"}</span>
                <form action={logout}><button className="button tertiary"><LogOut size={16} aria-hidden /> Sign out</button></form>
              </div>
            </details>
          </div>
        </div>
      </header>
      <nav className="mobile-nav" aria-label="Main navigation">
        {links.slice(0, 2).map(({ href, title, icon: Icon }) => <Link key={href} href={href}
          aria-current={current(href) ? "page" : undefined}><Icon size={22} aria-hidden />{title}</Link>)}
        <button type="button" className="mobile-record" onClick={() => openVoice()}><span><Mic size={20} aria-hidden /></span>Record</button>
        <Link href="/candidates" aria-current={current("/candidates") ? "page" : undefined}><Users size={22} aria-hidden />Candidates</Link>
      </nav>
    </>
  );
}

export function WorkspaceShell({ children, viewer }: { children: React.ReactNode; viewer: Viewer }) {
  return <VoiceWorkspace><Navigation viewer={viewer} /><main id="main" className="workspace-main">{children}</main></VoiceWorkspace>;
}
