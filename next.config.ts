import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets E2E runs use a separate build dir so they don't collide with dev/build.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  serverExternalPackages: ["@react-pdf/renderer"],
};

export default nextConfig;
