// Optional end-to-end validation. Generate silent test bars outside the repository.
// Browser routing substitutes files in memory for a reserved example domain.
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import assert from "node:assert/strict";
import { once } from "node:events";
import next from "next";
import { registerWall } from "../src/data/runtime";
import { validateWall } from "../src/data/config";

const host = "127.0.0.1",
  port = 32103;
const base = `http://${host}:${port}`;
const media = "https://media.example.invalid";
const camera = {
  name: "Video test",
  area: "Sample",
  category: "City",
  coords: [35.6, -82.5],
  precision: "area",
  provider: "Local tests",
  source: media + "/info",
  description: "Generated test bars",
};
const frame = media + "/image.svg";
const feed = {
  kind: "player",
  format: "hls",
  player: media + "/stream.m3u8",
  frame,
  wall: true,
  refresh: 60,
};
registerWall(
  validateWall({
    version: 1,
    frameOrigins: [media],
    cameras: [
      { ...camera, id: "adaptive", feed },
      {
        ...camera,
        id: "native",
        name: "MP4 test",
        feed: { ...feed, format: "video", player: media + "/movie.mp4" },
      },
      { ...camera, id: "snapshot", name: "Still test", feed: { kind: "snapshot", refresh: 60, frame } },
      { ...camera, id: "link", name: "Credit test", feed: { kind: "external" } },
    ],
  }),
);
process.env.NEXT_TELEMETRY_DISABLED = "1";

async function check(dir: string) {
  const ffmpeg = (...args: string[]) =>
    execFileSync(process.env.FFMPEG_PATH || "ffmpeg", ["-loglevel", "error", "-nostdin", ...args], {
      cwd: dir,
      timeout: 30000,
    });
  ffmpeg(
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=320x180:rate=12",
    "-an",
    "-t",
    "24",
    "-c:v",
    "libx264",
    "-g",
    "24",
    "-preset",
    "ultrafast",
    "-movflags",
    "+faststart",
    "movie.mp4",
  );
  ffmpeg(
    "-i",
    "movie.mp4",
    "-c",
    "copy",
    "-hls_list_size",
    "0",
    "-hls_time",
    "2",
    "-f",
    "hls",
    "stream.m3u8",
  );
  const files = new Map<string, Buffer>();
  for (const file of await readdir(dir)) files.set("/" + file, await readFile(join(dir, file)));
  files.set(
    "/image.svg",
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#549587"/></svg>',
    ),
  );
  const app = next({ dev: false, hostname: host, port });
  const serve = app.getRequestHandler();
  const server = createServer((req, res) => {
    if (req.headers.host !== host + ":" + port) {
      res.writeHead(403).end();
      return;
    }
    void serve(req, res);
  });
  try {
    await app.prepare();
    server.listen(port, host);
    await once(server, "listening");
    const browser = await chromium.launch({ channel: "chrome" });
    try {
      const page = await browser.newPage({ reducedMotion: "no-preference" });
      const outside = new Set<string>();
      const loaded = new Set<string>();
      await page.route("**/*", (r) => {
        const u = new URL(r.request().url());
        if (u.origin === base && u.pathname === "/api/frame") {
          return r.fulfill({ contentType: "image/svg+xml", body: files.get("/image.svg")! });
        }
        if (u.origin === base || u.protocol === "blob:" || u.protocol === "data:") return r.continue();
        const body = files.get(u.pathname);
        if (!body || u.origin !== media) {
          outside.add(u.origin);
          return r.abort();
        }
        loaded.add(u.pathname);
        const contentType = u.pathname.endsWith(".mp4")
          ? "video/mp4"
          : u.pathname.endsWith(".m3u8")
            ? "application/vnd.apple.mpegurl"
            : u.pathname.endsWith(".ts")
              ? "video/mp2t"
              : "image/svg+xml";
        return r.fulfill({ headers: { "access-control-allow-origin": "*" }, contentType, body });
      });
      await page.goto(base, { timeout: 60000 });
      await page.waitForFunction(
        () => {
          const videos = [...document.querySelectorAll("article video")];
          return (
            videos.length === 2 &&
            videos.every(
              (v) =>
                v instanceof HTMLVideoElement &&
                v.videoWidth === 320 &&
                v.muted &&
                !v.paused &&
                v.currentTime > 0.4,
            )
          );
        },
        null,
        { timeout: 25000 },
      );
      assert.ok(
        loaded.has("/movie.mp4") &&
          loaded.has("/stream.m3u8") &&
          [...loaded].some((p) => p.endsWith(".ts")),
      );
      await page.waitForSelector('[data-camera="snapshot"] img.frame');
      assert.equal(await page.locator(".tile").count(), 4);
      await page.locator('[data-camera="adaptive"] .open-tile').click();
      await page.waitForFunction(() => {
        const v = document.querySelector("dialog video");
        return v instanceof HTMLVideoElement && v.controls && v.currentTime > 0.35;
      });
      assert.equal(await page.locator("article video").count(), 0);
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Pause updates" }).click();
      assert.equal(await page.locator("video").count(), 0);
      assert.deepEqual([...outside], []);
      console.log(
        "Muted HLS and MP4 frames advanced in the grid. Detail, snapshot, attribution and pause passed.",
      );
    } finally {
      await browser.close();
    }
  } finally {
    server.closeAllConnections();
    server.close();
    await app.close();
  }
}
async function main() {
  const dir = await mkdtemp(join(tmpdir(), "wall-media-"));
  try {
    await check(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
// Exit only after
// the browser, server, and temporary fixture directory have been cleaned up.
void main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
