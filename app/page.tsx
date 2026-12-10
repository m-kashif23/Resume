import { ArrowRight, Check, FileText, FileUp, LockKeyhole, Mic, Pause, X } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/access";
import { login } from "./actions";
import { Brand, GoogleLogo } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { Waveform } from "@/components/waveform";

export const dynamic = "force-dynamic";

const steps = [
  { icon: FileUp, title: "Apply online", description: "Applicants submit a PDF or Word resume with their preferred internship dates. No account needed." },
  { icon: FileText, title: "Review with ease", description: "Rizurf reads each resume and prepares the candidate’s details for the team to confirm." },
  { icon: Mic, title: "Decide by voice", description: "Say shortlist, hold or reject. The decision, dates and notes are saved to the candidate together." },
];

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
          <h1 id="landing-title">Internship recruitment, simplified.</h1>
          <p className="hero-lead">Applicants submit their resume in minutes. The Rizurf team reviews every application and records each decision by voice.</p>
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

        <figure className="showcase" aria-label="Example of a voice decision being reviewed">
          <div className="showcase-card">
            <div className="showcase-note">
              <span className="showcase-mic"><Mic size={18} aria-hidden /></span>
              <Waveform className="showcase-wave" />
              <span className="showcase-time">0:18</span>
            </div>
            <blockquote>“Shortlist Nur Aisyah for the Data Science internship, starting 12 January for six months.”</blockquote>
            <div className="showcase-candidate">
              <span className="avatar avatar-blue" aria-hidden>NA</span>
              <div><strong>Nur Aisyah</strong><small>Data Science Intern · 12 Jan – 11 Jul 2027</small></div>
            </div>
            <div className="showcase-decisions" aria-hidden>
              <span className="is-selected"><Check size={16} /> Shortlist</span>
              <span><Pause size={15} /> Hold</span>
              <span><X size={16} /> Reject</span>
            </div>
          </div>
          <figcaption>Example</figcaption>
        </figure>

        <section className="steps" aria-labelledby="steps-title">
          <div className="steps-inner">
            <h2 id="steps-title">From application to decision.</h2>
            <ol>
              {steps.map(({ icon: Icon, title, description }, index) => (
                <li key={title}>
                  <span className="step-icon"><Icon size={22} aria-hidden /></span>
                  <span className="step-number">Step {index + 1}</span>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </li>
              ))}
            </ol>
            <Link href="/apply" className="link-arrow">Apply for an internship <ArrowRight size={17} aria-hidden /></Link>
          </div>
        </section>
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
