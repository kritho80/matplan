import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Matplan",
    short_name: "Matplan",
    description: "Familiens middagsplan og felles handleliste",
    start_url: "/",
    display: "standalone",
    background_color: "#fafaf9",
    theme_color: "#16a34a",
    lang: "nb",
    icons: [
      { src: "/icons/192", sizes: "192x192", type: "image/png" },
      { src: "/icons/512", sizes: "512x512", type: "image/png" },
      { src: "/icons/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
