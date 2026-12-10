import type { Metadata, Viewport } from "next";
import { Pwa } from "@/components/pwa";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Rizurf Hiring", template: "%s · Rizurf Hiring" },
  description: "Review internship resumes and shortlist candidates with a quick voice note.",
  applicationName: "Rizurf Hiring",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Rizurf Hiring", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f5f5f7" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" }],
};

const themeScript = "try{const t=localStorage.getItem('rizurf-theme');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t;}catch{}";

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <a href="#main" className="skip-link">Skip to content</a>
        {children}
        <Pwa />
      </body>
    </html>
  );
}
