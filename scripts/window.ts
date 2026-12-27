import { parseArgs } from "node:util";
import { openWindow, siteOrigin } from "./traffic/window";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";

// Finder can reopen the last deployment without another prompt. The file is
// kept outside the app bundle and contains a validated origin only.
const siteFile = ".local/hosted-origin";
async function chooseSite(change: boolean) {
  const existing = change ? "" : await readFile(siteFile, "utf8").catch(() => "");
  if (existing.trim()) return siteOrigin(existing.trim());
  const input = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const value = await input.question(
      "Paste the HTTPS home address of your own Asheville Live deployment and press Return.\n",
    );
    return siteOrigin(value.trim());
  } finally {
    input.close();
  }
}

async function run() {
  const { values } = parseArgs({
    options: {
      dev: { type: "boolean", default: false },
      site: { type: "string" },
      hosted: { type: "boolean" },
      configure: { type: "boolean" },
      view: { type: "string", default: "" },
      port: { type: "string", short: "p" },
    },
  });
  const rememberSite = values.configure || (values.hosted && !values.site);
  if (rememberSite && !values.site) values.site = await chooseSite(!!values.configure);
  if (values.port !== undefined) process.env.ASHEVILLE_PORT = values.port;
  if (values.site !== undefined && (!values.site || values.port))
    throw new Error("Choose a site address without a local --port option.");
  const { page, context, close, start, origin } = await openWindow({
    site: values.site,
    dev: values.dev,
    query: values.view,
  });
  const stop = () => void close().then(() => process.exit(0));
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  page.once("close", stop);
  context.once("close", stop);
  try {
    await start();
    if (values.site) {
      console.log(
        "Opening " + origin + " in this window. Sign in there if the deployment is protected.",
      );
      void page
        .locator('body[data-viewer="window"] main[data-playback="tab"]')
        .waitFor({ timeout: 180000 })
        .then(
          async () => {
            if (rememberSite && new URL(page.url()).origin === origin) {
              try {
                await mkdir(".local", { recursive: true });
                await writeFile(siteFile, origin + "\n", { mode: 0o600 });
              } catch {
                console.warn("This folder is read-only. The site address will be requested next time.");
              }
            }
            console.log("DriveNC controls connected to the hosted wall.");
          },
          () => {
            if (!page.isClosed())
              console.log(
                "Waiting for Asheville Live. Check the deployment URL and sign-in, and use the final domain after any redirects.",
              );
          },
        );
    }
    console.log("Asheville Live is open. Close the wall window to stop this session.");
  } catch {
    await close();
    throw new Error("Could not load the camera wall.");
  }
}
void run().catch((error: unknown) => {
  if ((error as NodeJS.ErrnoException)?.code === "EADDRINUSE") {
    console.error(
      "The viewer port is in use. Check for an open Asheville Live window or set ASHEVILLE_PORT to a different port.",
    );
    process.exitCode = 1;
    return;
  }
  console.error(
    "Cannot open the single-window viewer.",
    error instanceof Error ? error.message.split("\n")[0] : "",
  );
  console.error(
    "Use a current Google Chrome. In hosted mode, check the address and use your site's final domain.",
  );
  process.exitCode = 1;
});
