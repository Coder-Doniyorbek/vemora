/** @type {import('next').NextConfig} */
// NEXT_PUBLIC_INTERNAL_API_URL wins when set: hosting panels such as ITC-HOST pass only NEXT_PUBLIC_*
// variables into the image build, and rewrite destinations are fixed at build time.
const INTERNAL_API = process.env.NEXT_PUBLIC_INTERNAL_API_URL || process.env.INTERNAL_API_URL || "http://127.0.0.1:8000";

const nextConfig = {
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  // `next build` stops on ESLint errors and TypeScript errors (eslint.config.mjs); warnings do not.
  async rewrites() {
    // Same-origin API: in production Caddy routes /api straight to FastAPI (incl. WebSockets);
    // this rewrite is the fallback when the Next server is reached directly (dev, local tests).
    return [{ source: "/api/:path*", destination: `${INTERNAL_API}/api/:path*` }];
  },
  // Content-Security-Policy is set per request with a nonce in middleware.ts.
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }];
  },
};
export default nextConfig;
