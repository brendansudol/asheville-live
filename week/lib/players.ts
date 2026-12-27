import { chromium, type Browser, type Page } from "playwright-core";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { CameraIssue, type Raw } from "./picture";
import { study, source, type Id } from "./plan";
export const resortVideos: Partial<Record<Id, string>> = Object.fromEntries(
  study.views.flatMap((c) => (c.hls ? [[c.id, c.hls]] : [])),
);
export function safeBrowserRequest(address: string) {
  try {
    const u = new URL(address);
    if (u.protocol !== "https:" || u.username || u.password || u.port)
      return false;
    return (
      ["opencctv.org", "stream.resortcams.com"].includes(u.hostname) ||
      /^videos-[0-9]+[.]earthcam[.]com$/.test(u.hostname)
    );
  } catch {
    return false;
  }
}

async function openBrowser() {
  const local = process.platform === "darwin";
  const binary = local ? null : (await import("@sparticuz/chromium")).default;
  const executablePath = binary ? await binary.executablePath() : undefined;
  return chromium.launch({
    ...(local ? { channel: "chrome" } : { executablePath }),
    env: {
      PATH: process.env.PATH || "/usr/bin:/bin",
      LANG: "en_US.UTF-8",
      HOME: local ? process.env.HOME || "/tmp" : "/tmp",
      ...(process.env.LD_LIBRARY_PATH
        ? { LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH }
        : {}),
      ...(process.env.FONTCONFIG_PATH
        ? { FONTCONFIG_PATH: process.env.FONTCONFIG_PATH }
        : {}),
    },
    chromiumSandbox: local,
    headless: true,
    timeout: 18000,
    args: [
      "--mute-audio",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--no-pings",
      "--disable-background-networking",
      "--disable-webgl",
      "--disk-cache-size=1",
      "--no-first-run",
      ...(local ? [] : ["--no-zygote", "--disable-setuid-sandbox"]),
    ],
  });
}

const hlsScript = () =>
  readFile(
    join(process.cwd(), "node_modules/hls.js/dist/hls.light.min.js"),
    "utf8",
  );

function supportsPlayback(page: Page) {
  return page.evaluate(
    () =>
      typeof MediaSource !== "undefined" &&
      MediaSource.isTypeSupported('video/mp4; codecs="avc1.42E01E"'),
  );
}

// Verify that the workflow worker itself includes the browser, codecs and
// local playback script. No camera is contacted during the startup check.
export async function checkPlayer() {
  const browser = await openBrowser();
  try {
    const page = await browser.newPage();
    const script = await hlsScript();
    await page.addScriptTag({ content: script });
    return (
      (await supportsPlayback(page)) &&
      (await page.evaluate(() => "Hls" in window))
    );
  } finally {
    await browser.close();
  }
}

async function playResort(page: Page, src: string) {
  const script = await hlsScript();
  await page.setContent(
    "<style>*{margin:0}video{width:100%;height:100%;object-fit:contain}</style><video playsinline muted autoplay></video>",
  );
  await page.addScriptTag({ content: script });
  await page.evaluate((url) => {
    interface Player {
      loadSource(s: string): void;
      attachMedia(m: HTMLVideoElement): void;
      on(
        name: string,
        handler: (e: string, d: { details: { live: boolean } }) => void,
      ): void;
    }
    const Hls = (
      window as unknown as {
        Hls: {
          new (config: unknown): Player;
          Events: { LEVEL_LOADED: string };
        };
      }
    ).Hls;
    const hls = new Hls({
      enableWorker: false,
      lowLatencyMode: false,
      maxBufferLength: 12,
      liveSyncDurationCount: 2,
    });
    hls.on(Hls.Events.LEVEL_LOADED, (_e, event) => {
      document.body.dataset.source = event.details.live ? "live" : "replay";
    });
    hls.loadSource(url);
    hls.attachMedia(document.querySelector("video")!);
  }, src);
}
async function playerImage(browser: Browser, id: Id): Promise<Raw> {
  const ctx = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    serviceWorkers: "block",
    acceptDownloads: false,
    timezoneId: "America/New_York",
  });
  try {
    await ctx.route("**/*", (route) =>
      safeBrowserRequest(route.request().url())
        ? route.continue()
        : route.abort(),
    );
    const page = await ctx.newPage();
    page.setDefaultTimeout(13000);
    const view = source(id);
    const src = view?.hls;
    if (!(await supportsPlayback(page)))
      throw new CameraIssue("AVC playback unavailable");
    if (view?.embed) {
      const r = await page.goto(view.embed, {
        waitUntil: "domcontentloaded",
      });
      if (!r?.ok()) throw new CameraIssue("Player unavailable");
    } else if (src) await playResort(page, src);
    else throw new CameraIssue("Unknown player");
    const v = page.locator("video:visible").first();
    await v.waitFor({ state: "visible" });
    await v.evaluate((n) => {
      const el = n as HTMLVideoElement;
      el.muted = true;
      if (el.paused) void el.play().catch(() => {});
    });
    await page.waitForFunction(
      (resort: boolean) => {
        const v = document.querySelector("video");
        return (
          v &&
          (!resort || document.body.dataset.source === "live") &&
          !v.paused &&
          !v.ended &&
          v.readyState >= 2 &&
          v.videoWidth >= 480 &&
          v.getVideoPlaybackQuality().totalVideoFrames >= 5
        );
      },
      !!src,
      { timeout: 18000, polling: 250 },
    );
    const previous = await v.evaluate(
      (n) => (n as HTMLVideoElement).currentTime,
    );
    await page.waitForFunction(
      (last: number) => {
        const v = document.querySelector("video");
        return (
          v && v.currentTime > last + 0.45 && v.readyState >= 2 && !v.paused
        );
      },
      previous,
      { timeout: 6100, polling: 150 },
    );
    // Capture the presented frame at the original aspect ratio. Keep all visible credits.
    const size = await v.evaluate((n) => ({
      width: (n as HTMLVideoElement).videoWidth,
      height: (n as HTMLVideoElement).videoHeight,
    }));
    if (size.width < 1920) await page.setViewportSize(size);
    const data = await page.screenshot({ type: "png", timeout: 5800 });
    return { data, method: "player" };
  } finally {
    await ctx.close().catch(() => {});
  }
}
export function batchPlayer() {
  let instance: Promise<Browser> | undefined;
  return {
    async image(id: Id) {
      instance ??= openBrowser();
      return playerImage(await instance, id);
    },
    async close() {
      try {
        await (await instance)?.close();
      } catch {
        /* no live session */
      }
    },
  };
}
