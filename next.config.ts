import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["three"],
  images: {
    // The field guide's pictures are served sharper (88) than the default (75), in AVIF where supported.
    qualities: [75, 88],
    formats: ["image/avif", "image/webp"],
  },
};

export default nextConfig;
