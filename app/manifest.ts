import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Tuntun, pemandu perjalanan",
    short_name: "Tuntun",
    description: "Terjemahkan tulisan, cari jalan, dan pahami budaya setempat.",
    start_url: "/",
    display: "standalone",
    background_color: "#eceeeb",
    theme_color: "#14171a",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
