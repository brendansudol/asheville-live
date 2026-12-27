import { embedOrigins } from "./src/lib/embed-origins";
import type { NextConfig } from "next";

const config: NextConfig = {
  env: {
    NEXT_PUBLIC_ROAD_WALL: process.env.NEXT_PUBLIC_ROAD_WALL === "1" ? "1" : "0",
    NEXT_PUBLIC_HOSTED: process.env.VERCEL === "1" ? "1" : (process.env.NEXT_PUBLIC_HOSTED ?? "0"),
  },
  devIndicators: false,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          {
            key: "Content-Security-Policy",
            value:
              "base-uri 'self'; object-src 'none'; frame-ancestors 'self'; frame-src 'self' " +
              [...embedOrigins].join(" "),
          },
        ],
      },
    ];
  },
};
export default config;
