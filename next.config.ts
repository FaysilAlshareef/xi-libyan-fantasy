import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page reads live league data from the database, so pages render per request
  // (`dynamic = "force-dynamic"` in the root layout) instead of using Cache Components.
  cacheComponents: false,
  serverExternalPackages: ["@libsql/client"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
