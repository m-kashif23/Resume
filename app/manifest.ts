import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", name: "Rizurf Hiring", short_name: "Rizurf Hiring",
    description: "Internship applications, resume review and voice hiring decisions for the Rizurf team.",
    start_url: "/", scope: "/", display: "standalone", background_color: "#ffffff", theme_color: "#111e37",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
