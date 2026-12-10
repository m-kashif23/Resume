import Link from "next/link";
import { ApplicationForm } from "@/components/application-form";
import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";

export const metadata = {
  title: "Apply for an internship",
  description: "Submit your resume and internship dates to the Rizurf recruitment team.",
};

export default function ApplyPage() {
  return (
    <div className="landing">
      <header className="site-header">
        <div className="site-header-inner">
          <Brand />
          <div className="header-actions">
            <Link href="/" className="button tertiary recruiter-link">Recruiter sign-in</Link>
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main id="main" className="application-page">
        <div className="application-heading">
          <p className="eyebrow">Rizurf Internship Programme</p>
          <h1>Apply for an internship</h1>
          <p>Send your resume and availability to the Rizurf recruitment team.</p>
        </div>
        <ApplicationForm />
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
