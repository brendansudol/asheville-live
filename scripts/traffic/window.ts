import { registerWall } from "../../src/data/runtime";
import { settings } from "../../src/data";
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { chromium, type BrowserContext, type Page } from "playwright";
import { localRequest } from "./access";
import { attachWindow } from "./widget";
import { byId } from "../../src/data";
import { sizes } from "../../src/lib/directory";

const host = "127.0.0.1";
// A deployment must be chosen by the person launching the viewer. No URL
// from a web page or redirect can grant control of a different origin.
export function siteOrigin(input: string) {
  const invalid = () => {
    throw new Error(
      "Use the HTTPS home address of your Asheville Live site, with no path, password, query or fragment.",
    );
  };
  if (!/^https?:\/\/[^\s\\/?#@]+\/?$/i.test(input)) return invalid();
  const url = URL.parse(input);
  if (!url || url.username || url.password || url.pathname !== "/" || url.search || url.hash)
    return invalid();
  if (url.protocol !== "https:" && !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))
    return invalid();
  return url.origin;
}

export function preferenceFile(site?: string) {
  if (!site) return ".local/viewer.json";
  // Keep favorites local to one deployment, separate from offline/local state.
  const key = createHash("sha256").update(siteOrigin(site)).digest("hex").slice(0, 24);
  return ".local/site-" + key + ".json";
}

export function wallPreferences(data: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (!data || typeof data !== "object") return result;
  for (const [key, stored] of Object.entries(data)) {
    if (typeof stored !== "string" || stored.length > 8192) continue;
    try {
      const value = JSON.parse(stored);
      if (key === "avl.favorites.v1" && Array.isArray(value))
        result[key] = JSON.stringify([
          ...new Set(value.filter((id) => typeof id === "string" && byId.has(id))),
        ]);
      if (key === "avl.density.v1" && sizes.includes(value)) result[key] = stored;
      if (key === "avl.autoplay.v1" && typeof value === "boolean") result[key] = stored;
      if (key === "avl.video-limit.v2" && ["One", "Auto", "All"].includes(value)) result[key] = stored;
      if (key === "avl.widget-starts.v1" && Array.isArray(value))
        result[key] = JSON.stringify(
          value
            .filter((t) => Number.isSafeInteger(t) && t > Date.now() - 65000 && t <= Date.now())
            .slice(-8),
        );
    } catch {
      /* Ignore damaged preferences. */
    }
  }
  return result;
}

// Preserve only wall settings between launches. The temporary profile and all
// provider sessions are discarded. Ordinary browser profiles are never opened.
async function remember(page: Page, origin: string, statePath: string) {
  const initial = wallPreferences(
    await readFile(statePath, "utf8")
      .then((t) => JSON.parse(t))
      .catch(() => null),
  );
  let last = JSON.stringify(initial);
  await page.addInitScript(
    ({ origin, initial }) => {
      if (
        window !== window.top ||
        location.origin !== origin ||
        !["/", "/screen"].includes(location.pathname) ||
        sessionStorage.getItem("avl.restored")
      )
        return;
      for (const [key, value] of Object.entries(initial)) localStorage.setItem(key, value);
      sessionStorage.setItem("avl.restored", "1");
    },
    { origin, initial },
  );
  let writing = false;
  const save = async () => {
    if (writing || page.isClosed() || new URL(page.url()).origin !== origin) return;
    writing = true;
    try {
      const data = await page.evaluate((origin) => {
        if (location.origin !== origin || document.body?.dataset.viewer !== "window") return null;
        return Object.fromEntries(
          [
            "avl.favorites.v1",
            "avl.density.v1",
            "avl.video-limit.v2",
            "avl.autoplay.v1",
            "avl.widget-starts.v1",
          ].map((key) => [key, localStorage.getItem(key)]),
        );
      }, origin);
      if (!data) return;
      const json = JSON.stringify(wallPreferences(data));
      if (json === last) return;
      await mkdir(".local", { recursive: true });
      await writeFile(statePath, json, { mode: 0o600 });
      last = json;
    } finally {
      writing = false;
    }
  };
  const timer = setInterval(() => void save().catch(() => {}), 1000);
  page.once("close", () => clearInterval(timer));
}

async function viewer(test: boolean, show: boolean) {
  // One window is the actual UI. There are no hidden player pages and no
  // connection to an existing user profile. Pass an empty directory for a
  // fresh, disposable Playwright profile each time.
  const options = {
    headless: !show,
    chromiumSandbox: true,
    viewport: null,
    args: ["--app=about:blank", "--window-size=1440,920"],
    ignoreDefaultArgs: ["about:blank"],
    ...(test ? { reducedMotion: "no-preference" as const } : {}),
  };
  if (process.env.CHROMIUM_PATH)
    return chromium.launchPersistentContext("", {
      ...options,
      executablePath: process.env.CHROMIUM_PATH,
    });
  try {
    return await chromium.launchPersistentContext("", { ...options, channel: "chrome" });
  } catch {
    return chromium.launchPersistentContext("", { ...options, channel: "chromium" });
  }
}

async function localSite(dev: boolean, test: boolean) {
  const { default: next } = await import("next");
  // A loopback-only standard Next.js server. It cannot create a second browser.
  const port = test ? 0 : Number(process.env.ASHEVILLE_PORT ?? (dev ? 3000 : 37660));
  if (!test && (!Number.isInteger(port) || port < 1024 || port > 65535))
    throw new Error("Use an ASHEVILLE_PORT between 1024 and 65535.");
  registerWall(settings);
  const app = next({ dev, hostname: host, port });
  await app.prepare();
  const handle = app.getRequestHandler();
  const server = createServer((req, res) => {
    const address = server.address();
    if (!address || typeof address === "string" || !localRequest(req, address.port))
      return void res.writeHead(403).end();
    void handle(req, res);
  });
  if (dev) {
    const upgrade = app.getUpgradeHandler();
    server.on("upgrade", (req, socket, head) => {
      const address = server.address();
      if (
        !address ||
        typeof address === "string" ||
        !localRequest(req, address.port, true) ||
        !req.url?.startsWith("/_next/")
      )
        return socket.destroy();
      void upgrade(req, socket, head);
    });
  }
  const close = async () => {
    if (server.listening) {
      server.close();
      server.closeAllConnections();
    }
    await app.close();
  };
  try {
    server.listen(port, host);
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Local server did not start.");
    return { origin: "http://" + host + ":" + address.port, close };
  } catch (error) {
    await close();
    throw error;
  }
}

export async function openWindow({
  test = false,
  show = true,
  query = "",
  dev = false,
  site = "",
} = {}) {
  if (process.env.VERCEL) throw new Error("The single-window launcher runs on your own computer.");
  if (process.env.AVL_VIEWER_ONLY === "1" && !site)
    throw new Error("Open the hosted viewer with --hosted or --site.");
  if (site && dev) throw new Error("Use either a hosted site or the local development server.");
  // A hosted launch has no local HTTP listener, relay, background player
  // or proxy. The single foreground browser connects to the site itself.
  const local = site ? null : await localSite(dev, test);
  const origin = local?.origin ?? siteOrigin(site);
  let context: BrowserContext | undefined;
  let closing: Promise<void> | undefined;
  const shutdown = async () => {
    await Promise.all([context?.close().catch(() => {}), local?.close()]);
  };
  const close = () => (closing ??= shutdown());
  try {
    context = await viewer(test, show);
    const page = context.pages()[0] ?? (await context.newPage());
    if (context.pages().length !== 1) throw new Error("The viewer needs a single initial window.");
    if (!test) await remember(page, origin, preferenceFile(site));
    attachWindow(page, origin);
    if (test && !show) await page.setViewportSize({ width: 1440, height: 895 });
    const url = new URL(query === "traffic" ? "/traffic" : "/", origin);
    if (query !== "traffic") url.search = query;
    return {
      page,
      origin,
      close,
      context,
      start: () => page.goto(url.toString(), { waitUntil: "domcontentloaded" }),
    };
  } catch (error) {
    await close();
    throw error;
  }
}
