import type { MetadataRoute } from "next";

/** Lets phones install the site as an app ("Add to home screen"). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "XI Libyan Fantasy",
    short_name: "XI Fantasy",
    description: "مجتمع فانتازي كرة القدم · Fantasy football community",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#040a18",
    theme_color: "#040a18",
    lang: "ar",
    dir: "rtl",
    icons: [
      { src: "/icons/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
