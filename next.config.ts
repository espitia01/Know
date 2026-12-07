import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["firebase-admin", "pdf-lib"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
