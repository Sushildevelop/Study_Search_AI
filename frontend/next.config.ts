import type { NextConfig } from "next";

// In development the Next server proxies /api to FastAPI, so the browser sees a single origin and
// the HttpOnly refresh cookie works without cross-site configuration. In production nginx does this.
const apiProxyTarget = process.env.API_PROXY_TARGET ?? "http://localhost:8000";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: "standalone",
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiProxyTarget}/api/:path*` }];
  },
};

export default nextConfig;
