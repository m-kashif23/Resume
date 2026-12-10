import Link from "next/link";
import { ApplicationForm } from "@/components/application-form";
import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";

export const metadata = {
  title: "Apply for an internship",
  description: "Submit your résumé and internship dates to Rizurf Hiring.",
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
        <div className="page-heading">
          <div>
            <h1>Apply for an internship</h1>
            <p>Send your résumé and availability to the Rizurf recruitment team.</p>
          </div>
        </div>
        <ApplicationForm />
      </main>
    </div>
  );
}
