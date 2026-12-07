import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["firebase-admin", "pdf-lib"],
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        // Prevent Firebase Hosting CDN from caching prerendered HTML across Cloud Run deploys
        source: "/((?!_next/static|_next/image|trust|favicon.ico|logo.png|icon.png|apple-touch-icon.png).*)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=0, s-maxage=0, must-revalidate",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
