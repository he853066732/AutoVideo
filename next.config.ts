import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // These packages resolve platform-specific executable paths at runtime.
  // Bundling them rewrites __dirname into .next/server and makes the binaries
  // appear missing even though they exist under node_modules.
  serverExternalPackages: ["ffmpeg-static", "ffprobe-static"],
};

export default nextConfig;
