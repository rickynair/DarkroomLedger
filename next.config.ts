import type { NextConfig } from "next";

// No full Content-Security-Policy on purpose: Next's inline bootstrap scripts and the pdf.js worker would need
// nonces/'unsafe-inline' and a worker allowance. A CSP with only frame-ancestors is safe and included below.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  // Lets E2E runs use a separate build dir so they don't collide with dev/build.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  serverExternalPackages: ["@react-pdf/renderer"],
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // The service worker script must always be revalidated so updates roll out.
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, max-age=0, must-revalidate" }] },
    ];
  },
  // Restoring a backup uploads the JSON file to a server action (logo and data can pass the 1MB default).
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
};

export default nextConfig;
