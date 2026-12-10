import type { NextConfig } from "next";

// Files the resume reader loads at run time, which the bundler cannot see. Every route that reads a resume needs them.
const resumeReader = ["./node_modules/pdf-parse/dist/pdf-parse/*/pdf.worker.mjs", "./node_modules/@napi-rs/canvas/**",
  "./node_modules/@napi-rs/canvas-linux-x64-gnu/**", "./node_modules/@napi-rs/canvas-linux-arm64-gnu/**"];

const config: NextConfig = {
  serverExternalPackages: ["pdf-parse", "@napi-rs/canvas", "write-excel-file", "googleapis", "mammoth"],
  outputFileTracingIncludes: {
    "/api/resumes/*": resumeReader,
    "/api/candidates/*/resume": resumeReader,
  },
  async redirects() {
    // The recruiter upload page was removed; applications now arrive through /apply.
    return [{ source: "/upload", destination: "/candidates", permanent: false }];
  },
  async headers() {
    return [{
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Permissions-Policy", value: "microphone=(self), camera=(), geolocation=()" },
      ],
    }];
  },
};

export default config;
