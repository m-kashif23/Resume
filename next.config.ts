import type { NextConfig } from "next";

const config: NextConfig = {
  serverExternalPackages: ["pdf-parse", "@napi-rs/canvas", "write-excel-file", "googleapis", "mammoth"],
  outputFileTracingIncludes: {
    "/api/resumes/*": ["./node_modules/pdf-parse/dist/pdf-parse/*/pdf.worker.mjs", "./node_modules/@napi-rs/canvas/**",
      "./node_modules/@napi-rs/canvas-linux-x64-gnu/**", "./node_modules/@napi-rs/canvas-linux-arm64-gnu/**"],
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
