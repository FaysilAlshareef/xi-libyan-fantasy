import type { MetadataRoute } from "next";

/** Keep crawlers off pages that only cost server time: admin, API, and the open-ended compare and suggestion pages. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/api/", "/compare", "/suggestions"], crawlDelay: 10 },
  };
}
