import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", name: "Rizurf Hiring", short_name: "Rizurf Hiring",
    description: "Resume review and voice shortlisting for the Rizurf team.",
    start_url: "/", scope: "/", display: "standalone", background_color: "#f5f5f7", theme_color: "#0071e3",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
