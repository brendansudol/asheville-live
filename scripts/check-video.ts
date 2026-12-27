// A live opt-in check for the actual local server. Observes decoded video
// in a fresh browser context, including cross-origin provider frames.
import { setTimeout as delay } from "node:timers/promises";
import { chromium, type Page } from "playwright";
import { byId, townRoads } from "../src/data";
import { localCamera } from "../src/lib/model";

type Sample = { width: number; time: number; frames: number; muted: boolean };
const example = townRoads.slice(0, 2);

async function sample(page: Page, id: string): Promise<Sample | undefined> {
  const tile = page.locator('[data-camera="' + id + '"]');
  const camera = byId.get(id)!;
  const movies = localCamera(camera)
    ? tile.locator(".local-video video")
    : tile.frameLocator("iframe").locator("video");
  const media = await movies.evaluateAll((elements) =>
    elements.map((element) => {
      const video = element as HTMLVideoElement;
      if (video.paused || video.readyState < 2 || !video.videoWidth) return;
      return {
        width: video.videoWidth,
        time: video.currentTime,
        frames: video.getVideoPlaybackQuality().totalVideoFrames,
        muted: video.muted,
      };
    }),
  );
  return media.find(Boolean);
}

async function main() {
  const args = [...new Set(process.argv.slice(2))];
  const ids = args.length ? args : example;
  if (!ids.length) throw new Error("Configure camera IDs first.");
  for (const id of ids) {
    const c = byId.get(id);
    if (!c || (!localCamera(c) && c.feed.kind !== "player"))
      throw new Error("Use video IDs from the directory. Invalid ID " + id);
  }
  const url = new URL(process.env.BASE_URL || "http://127.0.0.1:37619");
  if (
    url.protocol !== "http:" ||
    !["localhost", "127.0.0.1"].includes(url.hostname) ||
    url.username ||
    url.password
  )
    throw new Error("This check only runs against a local HTTP server.");
  const info = await fetch(new URL("/api/traffic", url), {
    redirect: "error",
    signal: AbortSignal.timeout(4500),
  });
  if (!info.ok || !(await info.json()).enabled)
    throw new Error("Start the optional relay with npm run start:helper or npm run dev:helper.");
  url.pathname = "/";
  url.search = new URLSearchParams({ cameras: ids.join(","), layout: "fit" }).toString();
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    chromiumSandbox: true,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1520, height: 950 },
      reducedMotion: "no-preference",
    });
    await page.goto(url.href, { waitUntil: "domcontentloaded" });
    const pending = new Set(ids);
    const previous = new Map<string, Sample>();
    const start = Date.now();
    const roadCount = ids.filter((id) => byId.get(id)?.provider === "NCDOT").length;
    const limit = 95000 + Math.floor(roadCount / 8) * 65000;
    while (pending.size && Date.now() - start < limit) {
      await delay(2300);
      await Promise.all(
        [...pending].map(async (id) => {
          const now = await sample(page, id).catch(() => undefined);
          if (!now) return;
          const past = previous.get(id);
          previous.set(id, now);
          if (past && now.time > past.time + 0.2 && now.frames > past.frames + 1) {
            console.log(
              "MOVING",
              id,
              now.width + "px",
              "+" + (now.frames - past.frames) + " decoded frames",
              Math.round((Date.now() - start) / 1000) + "s",
            );
            pending.delete(id);
          }
        }),
      );
    }
    for (const id of pending) console.error("NO MOTION CONFIRMED", id);
    console.log(ids.length - pending.size, "of", ids.length, "players advanced without a click.");
    if (pending.size) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}
void main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
