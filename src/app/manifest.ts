import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SamePage — Spoiler-Free Book, Show & Anime Clubs",
    short_name: "SamePage",
    description:
      "Read together at your own pace with zero spoilers. Enforced by AWS Amplify Gen 3 PostgreSQL 17 Row-Level Security.",
    start_url: "/",
    display: "standalone",
    background_color: "#FAF7F2",
    theme_color: "#1C1917",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
