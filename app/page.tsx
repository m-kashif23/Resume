import { AudioLines, CalendarDays, Check, FileText, FileUp, ListFilter, LockKeyhole, Mic, Users } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/access";
import { login } from "./actions";
import { Brand, GoogleLogo } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { Waveform } from "@/components/waveform";

export const dynamic = "force-dynamic";

const features = [
  { icon: FileText, title: "Resume review", description: "Pull candidate details from PDF and Word resumes." },
  { icon: Mic, title: "Voice shortlisting", description: "Capture the role, dates, and notes in one recording." },
  { icon: Users, title: "Candidate pipeline", description: "Track decisions and share the shortlist with your team." },
];

export default async function Landing() {
  if (await getViewer()) redirect("/dashboard");
  return (
    <div className="landing">
      <header className="site-header">
        <div className="site-header-inner"><Brand /><ThemeToggle /></div>
      </header>
      <main id="main" className="landing-main">
        <section className="landing-hero" aria-labelledby="landing-title">
          <div className="landing-copy">
            <h1 id="landing-title">Find great interns.<br /><span>Faster.</span></h1>
            <p>Upload resumes, capture a quick voice note, and turn your picks into a shortlist.</p>
            <div className="landing-actions">
              <Link href="/apply" className="button primary"><FileUp size={18} aria-hidden /> Apply / Submit résumé</Link>
              <form action={login}>
                <button className="button google-button" aria-describedby="recruiter-access-note">
                  <GoogleLogo /> Continue with Google
                </button>
              </form>
            </div>
            <div id="recruiter-access-note" className="access-note"><LockKeyhole size={15} aria-hidden /> Google sign-in for Rizurf recruiters</div>
          </div>
          <figure className="landing-visual" aria-label="An example voice shortlist showing a candidate, a recording, and the internship dates">
            <div className="visual-grid" />
            <div className="visual-orbit orbit-one" /><div className="visual-orbit orbit-two" />
            <div className="mock-window">
              <div className="mock-heading">
                <span className="square-icon blue-icon"><AudioLines size={22} aria-hidden /></span>
                <div><strong>Voice shortlist</strong><small>Candidate review</small></div>
                <ListFilter size={19} className="mock-filter" aria-hidden />
              </div>
              <div className="mock-candidate">
                <span className="avatar avatar-blue">NA</span>
                <div><strong>Nur Aisyah</strong><small>Data Science Intern</small></div>
                <span className="mock-pill"><Check size={15} aria-hidden /> Matched</span>
              </div>
              <div className="mock-audio">
                <span className="mock-mic"><Mic size={19} aria-hidden /></span>
                <Waveform />
                <span>0:24</span>
              </div>
              <div className="mock-dates">
                <span className="square-icon blue-icon"><CalendarDays size={19} aria-hidden /></span>
                <div><small>Internship dates</small><strong>12 Jan – 11 Jul 2027</strong></div>
              </div>
            </div>
            <figcaption>Example shortlist</figcaption>
          </figure>
        </section>
        <section className="landing-features" aria-label="Hiring workflow">
          {features.map(({ icon: Icon, title, description }) => (
            <article key={title}>
              <span className="square-icon blue-icon"><Icon size={21} aria-hidden /></span>
              <div><h2>{title}</h2><p>{description}</p></div>
            </article>
          ))}
        </section>
      </main>
      <footer className="landing-footer"><span>Rizurf Hiring</span><span>Internship recruitment workspace</span></footer>
    </div>
  );
}
