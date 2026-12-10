import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Monorepo layout: portal/ lives one level below the repo root, so
  // Turbopack needs the workspace root to resolve native deps (.env too).
  turbopack: {
    root: __dirname,
  },
};

export default nextConfig;
