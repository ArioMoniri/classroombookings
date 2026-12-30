import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: true,
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  typescript: { ignoreBuildErrors: false },
  // room photos and the organisation's logo are served by the backend; in production nginx answers this path before
  // Next sees it, so the rewrite only matters for `next dev` and the browser tests
  rewrites: async () => [
    { source: "/uploads/rooms/:path*", destination: `${(process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, "")}/uploads/rooms/:path*` },
  ],
};

export default nextConfig;
