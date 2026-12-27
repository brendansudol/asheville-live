import { build } from "esbuild";

// Compile the custom Node entry separately. No browser-control package is
// shipped to clients. The Playwright callbacks must stay self-contained.
await build({
  entryPoints: ["scripts/family/server.ts"],
  outfile: ".family/server.cjs",
  bundle: true,
  platform: "node",
  target: "node22",
  packages: "external",
  format: "cjs",
});
