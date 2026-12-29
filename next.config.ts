import type { NextConfig } from "next";

import { UPLOAD_BODY_LIMIT_BYTES } from "./src/lib/upload-limit";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Both caches sometimes serve stale CSS from the Tailwind loader
    // (e.g. a new @theme breakpoint missing until .next was deleted).
    turbopackFileSystemCacheForBuild: false,
    turbopackFileSystemCacheForDev: false,
    // Next's default is 1 MB, too small for resume uploads.
    serverActions: { bodySizeLimit: UPLOAD_BODY_LIMIT_BYTES },
  },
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
