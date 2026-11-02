import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Magic Flow",
    short_name: "Magic Flow",
    description: "CRM and project management for general contractors.",
    start_url: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#0e3a66",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icon-maskable.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
    ],
  };
}
