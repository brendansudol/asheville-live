// Offline integration check for a planned, cross-worker handoff. Generate two
// independent AVC timelines in a disposable browser. No camera is contacted.
import { chromium, type Page, type WebSocketRoute } from "playwright";
import { strict as assert } from "node:assert";
import { openServer, packed } from "../tests/server";
import { testWall } from "../tests/fixtures";
import { setTimeout as wait } from "node:timers/promises";
import { codec, fragmenter, tile, type Segment } from "./family/media";
import { packet } from "./family/protocol";
import { INIT, MEDIA } from "../src/lib/road-wire";

async function samples(page: Page, first: boolean) {
  const chunks = await page.evaluate(
    async ({ first, tile, codec }) => {
      const base64 = {
        encode(bytes: Uint8Array) {
          return btoa(String.fromCharCode(...bytes));
        },
      };
      const frames: { time: number; key: boolean; data: string; config?: string }[] = [];
      const canvas = document.createElement("canvas");
      canvas.width = tile.width;
      canvas.height = tile.height;
      const ctx = canvas.getContext("2d")!;
      const encoder = new VideoEncoder({
        output(chunk, metadata) {
          const bytes = new Uint8Array(chunk.byteLength);
          chunk.copyTo(bytes);
          const desc = metadata?.decoderConfig?.description;
          frames.push({
            time: chunk.timestamp,
            key: chunk.type === "key",
            data: base64.encode(bytes),
            config: desc
              ? base64.encode(
                  ArrayBuffer.isView(desc)
                    ? new Uint8Array(desc.buffer, desc.byteOffset, desc.byteLength)
                    : new Uint8Array(desc),
                )
              : undefined,
          });
        },
        error(err) {
          throw err;
        },
      });
      encoder.configure({
        codec,
        width: tile.width,
        height: tile.height,
        framerate: tile.fps,
        bitrate: tile.bitrate,
        latencyMode: "realtime",
        avc: { format: "avc" },
      });
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = first ? "#0a2038" : "#145738";
        ctx.fillRect(0, 0, tile.width, tile.height);
        ctx.fillStyle = "#e7fcfd";
        ctx.fillRect((i * 7) % 440, 80, 32, 100);
        const f = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / tile.fps) });
        encoder.encode(f, { keyFrame: i % 6 === 0 });
        f.close();
        if (i % 6 === 5) await encoder.flush();
      }
      await encoder.flush();
      encoder.close();
      return frames;
    },
    { first, tile, codec },
  );
  const parts: Segment[] = [];
  const mux = await fragmenter(tile, (segment) => parts.push(segment));
  try {
    for (const chunk of chunks) await mux.push(chunk);
  } finally {
    await mux.close();
  }
  assert.ok(parts.length >= 9, "Expected a fragmented AVC sample");
  const init = Buffer.from(parts[0].init);
  if (!first) {
    // Make the MP4 movie creation time differ even on deterministic muxers.
    const header = init.indexOf("mvhd");
    assert.ok(header > 0);
    init[header + (init[header + 4] === 1 ? 15 : 11)] ^= 1;
  }
  return { init, parts };
}
async function main() {
  const local = await openServer(packed(testWall));
  assert.ok(local);
  const { origin } = local;
  const browser = await chromium
    .launch({ channel: process.env.TEST_BROWSER === "chrome" ? "chrome" : undefined })
    .catch(async (e) => {
      await local.close();
      throw e;
    });
  try {
    const page = await browser.newPage({ reducedMotion: "no-preference" });
    await page.route("**/*", async (r) => {
      const u = new URL(r.request().url());
      if (u.origin !== origin) return r.abort();
      if (u.pathname === "/api/weather") return r.fulfill({ json: {} });
      if (u.pathname === "/api/frame")
        return r.fulfill({
          contentType: "image/svg+xml",
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"/>',
        });
      return r.continue();
    });
    // Sign in through the real form. An empty single-camera screen makes
    // no media requests before the test installs its socket handler.
    await page.goto(origin + "/screen");
    await page.fill("input[name=password]", local.password);
    await Promise.all([page.waitForNavigation(), page.click("button[type=submit]")]);
    const response = await page.goto(origin + "/api/roads/status");
    assert.equal(response?.status(), 200);
    const before = await samples(page, true);
    const after = await samples(page, false);
    assert.ok(!before.init.equals(after.init));
    const sockets: WebSocketRoute[] = [];
    await page.routeWebSocket("**/api/roads/live", (ws) => {
      sockets.push(ws);
      ws.onMessage(() => {});
    });
    await page.goto(origin + "/?cameras=nc-64001&layout=fit");
    const socket = async (n: number) => {
      for (let i = 0; i < 80 && !sockets[n]; i++) await wait(100);
      assert.ok(sockets[n], "Client should establish a replacement");
      return sockets[n];
    };
    const first = await socket(0);
    const send = (ws: WebSocketRoute, group: typeof before, i: number) => {
      if (i === 0) ws.send(packet(64001, INIT, group.init));
      ws.send(packet(64001, MEDIA, group.parts[i].media));
    };
    for (let i = 0; i < 5; i++) send(first, before, i);
    const v = page.locator(".tile .web-video video");
    await page.locator('.tile .web-video[data-state="live"]').waitFor({ timeout: 9000 });
    const read = () =>
      v.evaluate((el) => {
        const video = el as HTMLVideoElement;
        const c = document.createElement("canvas");
        c.width = 1;
        c.height = 1;
        const ctx = c.getContext("2d")!;
        ctx.drawImage(video, 0, 0, 1, 1);
        const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
        return {
          time: video.currentTime,
          src: video.src,
          live: video.parentElement?.dataset.state === "live",
          color: g > b && g > r ? "green" : "blue",
        };
      });
    const original = await read();
    assert.equal(original.color, "blue");
    first.send(JSON.stringify({ type: "renew" }));
    const replacement = await socket(1);
    replacement.send(JSON.stringify({ type: "queued", id: 64001 }));
    await wait(340);
    for (let i = 0; i < 7; i++) send(replacement, after, i);
    let previous = original.time;
    let changed = false;
    for (let i = 0; i < 40; i++) {
      await wait(120);
      const frame = await read();
      assert.equal(frame.src, original.src, "The existing video buffer should survive a transfer");
      assert.ok(frame.live && frame.time >= previous, "Video should stay live on a single timeline");
      previous = frame.time;
      if (frame.color === "green") {
        changed = true;
        break;
      }
    }
    assert.ok(changed, "The second encoder should become visible");
    console.log(
      "Replacement frames displayed without a reset. Playback time advanced by",
      (previous - original.time).toFixed(2),
      "seconds.",
    );
  } finally {
    await browser.close();
    await local.close();
  }
}
void main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
