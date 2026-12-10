import type { Metadata, Viewport } from "next";
import { Inter_Tight } from "next/font/google";
import { Pwa } from "@/components/pwa";
import "./globals.css";

const interTight = Inter_Tight({ subsets: ["latin"], display: "swap", variable: "--font-inter-tight" });

export const metadata: Metadata = {
  title: { default: "Rizurf Hiring", template: "%s · Rizurf Hiring" },
  description: "Apply for a Rizurf internship, review applications and record hiring decisions by voice.",
  applicationName: "Rizurf Hiring",
  manifest: "/manifest.webmanifest",
  icons: { icon: [{ url: "/favicon.png", sizes: "48x48" }, { url: "/icon-192.png", sizes: "192x192" }], apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Rizurf Hiring", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" }],
};

const themeScript = "try{const t=localStorage.getItem('rizurf-theme');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t;}catch{}";

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={interTight.variable} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <a href="#main" className="skip-link">Skip to content</a>
        {children}
        <Pwa />
      </body>
    </html>
  );
}
