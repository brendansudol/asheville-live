import { withWorkflow } from "workflow/next";
import type { NextConfig } from "next";
import { illustratedPreview } from "./lib/bindings";

const videoFiles = [
  "./node_modules/@sparticuz/chromium/bin/**",
  "./node_modules/hls.js/dist/hls.light.min.js",
  "./node_modules/playwright-core/**/*",
];
const config: NextConfig = {
  // The gallery is also checked out below the container app's lockfile.
  // Keep its bundling and file tracing relative to this project in either layout.
  turbopack: { root: process.cwd() },
  outputFileTracingRoot: process.cwd(),
  // Only this public Boolean is compiled into the UI. Production still reads the protected APIs.
  env: { STUDY_EXAMPLES: illustratedPreview(process.env) ? "1" : "0" },
  poweredByHeader: false,
  devIndicators: false,
  serverExternalPackages: [
    "@sparticuz/chromium",
    "playwright-core",
    "sharp",
    "hls.js",
  ],
  outputFileTracingIncludes: {
    "/.well-known/workflow/v1/flow": videoFiles,
    "/api/control": videoFiles,
  },
  async headers() {
    const debug =
      process.env.NODE_ENV === "development" && !process.env.VERCEL
        ? " 'unsafe-eval'"
        : "";
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "X-Robots-Tag",
            value: "noindex, nofollow, noarchive, noimageindex",
          },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Content-Security-Policy",
            value: `default-src 'self'; script-src 'self' 'unsafe-inline'${debug}; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'`,
          },
        ],
      },
    ];
  },
};
export default withWorkflow(config);
