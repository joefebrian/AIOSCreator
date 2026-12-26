import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  serverExternalPackages: ["@resvg/resvg-js", "sharp"],
  allowedDevOrigins: [
    "192.168.18.36",
    "127.0.0.1",
    "localhost",
    "100.77.69.45",
    "aioscreator.tailc20c39.ts.net",
    "*.tailc20c39.ts.net",
  ],
  experimental: {
    serverActions: { bodySizeLimit: "128mb" },
    proxyClientMaxBodySize: "128mb",
  },
  async redirects() {
    return [
      { source: "/content", destination: "/create/ugc", permanent: false },
      { source: "/create/ugc-factory", destination: "/create/ugc", permanent: false },
      { source: "/create/ugc-generator/carousel", destination: "/create/ugc?tab=carousel", permanent: false },
      { source: "/research", destination: "/intelligence/research", permanent: false },
      { source: "/production", destination: "/create/motion", permanent: false },
      { source: "/distribute", destination: "/distribute/calendar", permanent: false },
      { source: "/grow", destination: "/grow/engine", permanent: false },
      { source: "/system", destination: "/system/settings", permanent: false },
    ];
  },
};

export default nextConfig;
