import type { NextConfig } from "next";

/**
 * Org Brain's web API, served on this app's own address. The http adapter
 * calls `/api/...` (NEXT_PUBLIC_WEWEBPLUS_API_URL's default), and Vercel
 * passes each request on to Org Brain with its `Authorization: Bearer` Clerk
 * token. The browser then makes no cross-origin request, so Org Brain needs
 * no CORS. WEWEBPLUS_API_ORIGIN overrides the target, for a preview of
 * Org Brain.
 */
const ORG_BRAIN_API = (process.env.WEWEBPLUS_API_ORIGIN ?? "https://wewebplus-software-factory.vercel.app/eve/specification/v1").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${ORG_BRAIN_API}/:path*` }];
  },
  cacheComponents: true,
  partialPrefetching: true,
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
