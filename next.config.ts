import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets E2E runs use a separate build dir so they don't collide with dev/build.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  serverExternalPackages: ["@react-pdf/renderer"],
  // Restoring a backup uploads the JSON file to a server action (logo and data can pass the 1MB default).
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
};

export default nextConfig;
