import { Check, FileText, FileUp, LockKeyhole } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/access";
import { login } from "./actions";
import { Brand, GoogleLogo } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";

export const dynamic = "force-dynamic";

export default async function Landing() {
  if (await getViewer()) redirect("/dashboard");
  return (
    <div className="landing">
      <header className="site-header">
        <div className="site-header-inner"><Brand /><ThemeToggle /></div>
      </header>
      <main id="main">
        <section className="hero" aria-labelledby="landing-title">
          <p className="eyebrow">Rizurf Internship Programme</p>
          <h1 id="landing-title">Drop your resume, <span>we will handle the rest.</span></h1>
          <div className="hero-actions">
            <Link href="/apply" className="button primary large"><FileUp size={18} aria-hidden /> Submit your resume</Link>
            <form action={login}>
              <button className="button secondary large google-button" aria-describedby="recruiter-access-note">
                <GoogleLogo /> Continue with Google
              </button>
            </form>
          </div>
          <p id="recruiter-access-note" className="access-note"><LockKeyhole size={14} aria-hidden /> Google sign-in is for approved Rizurf recruiters.</p>
        </section>

        <div className="drop-visual" aria-hidden>
          <div className="drop-stage">
            <span className="drop-glow" />
            <span className="drop-tray" />
            <span className="drop-sheet drop-sheet-back" />
            <span className="drop-sheet drop-sheet-mid" />
            <div className="drop-sheet drop-doc">
              <div className="doc-head">
                <span className="doc-icon"><FileText size={22} /></span>
                <span className="doc-lines"><i className="doc-strong" /><i className="doc-short" /></span>
              </div>
              <div className="doc-lines"><i className="doc-label" /><i /><i /><i className="doc-mid" /></div>
              <div className="doc-lines"><i className="doc-label" /><i /><i className="doc-mid" /></div>
              <div className="doc-chips"><i /><i /><i /></div>
              <span className="doc-scan" />
            </div>
            <span className="drop-badge"><Check size={16} strokeWidth={2.4} /> Received</span>
          </div>
        </div>
      </main>
      <footer className="site-footer">
        <div className="site-footer-inner">
          <span>© {new Date().getFullYear()} Rizurf Technology Sdn. Bhd.</span>
          <span>Rizurf Hiring</span>
        </div>
      </footer>
    </div>
  );
}
