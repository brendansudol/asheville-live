// Live opt-in test. Uses a disposable browser as the viewer.
// No helper service, profile reuse, media URLs, or recording.
import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import { openWindow } from "./traffic/window";
import { setTimeout as wait } from "node:timers/promises";
import { type Locator } from "playwright";
import { byId, townRoads } from "../src/data";
import { hasRoadPlayer } from "../src/lib/model";

async function media(slot: Locator) {
  const video = slot.frameLocator("iframe").locator("video");
  return video.evaluate(
    (v: HTMLVideoElement) => ({
      id: v.id.split("-")[0],
      width: v.videoWidth,
      height: v.videoHeight,
      time: v.currentTime,
      frames: v.getVideoPlaybackQuality().totalVideoFrames,
      muted: v.muted,
      paused: v.paused,
    }),
    undefined,
    { timeout: 5000 },
  );
}
async function check() {
  const { values, positionals } = parseArgs({
    options: { site: { type: "string" } },
    allowPositionals: true,
  });
  const picked = [...new Set(positionals)];
  const ids = picked.length ? picked : townRoads.slice(0, 4);
  assert(
    ids.length > 0 && ids.length <= 8 && ids.every((id) => byId.has(id) && hasRoadPlayer(byId.get(id)!)),
    "Select 1–8 DriveNC camera IDs.",
  );
  const { page, close, context, origin, start } = await openWindow({
    test: true,
    site: values.site,
    show: process.env.SHOW_VIEWER === "1",
    query: new URLSearchParams({ cameras: ids.join(","), layout: "fit" }).toString(),
  });
  try {
    assert.equal(context.pages().length, 1);
    const helper = await fetch(new URL("/api/traffic", origin), {
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(
      (await helper.json()).enabled,
      false,
      "Testing requires a window without the background service",
    );
    let connections = 0;
    let widgets = 0;
    page.on("websocket", (socket) => {
      if (new URL(socket.url()).pathname === "/api/traffic/live") connections++;
    });
    page.on("request", (request) => {
      if (
        request.resourceType() === "document" &&
        request.url().startsWith("https://www.drivenc.gov/Map/EmbeddedMap?")
      )
        widgets++;
    });
    await start();
    await page.locator('main[data-playback="tab"]').waitFor({ timeout: 10000 });
    const tile = (id: string) => page.locator('[data-camera="' + id + '"]');
    const live = '.widget-video[data-state="live"]';
    const started = Date.now();
    let last = "";
    while (Date.now() - started < 205000) {
      const states = await page
        .locator(".widget-video")
        .evaluateAll((els) => els.map((el) => el.getAttribute("data-state")));
      if (states.join() !== last)
        console.log(Math.round((Date.now() - started) / 1000) + "s", (last = states.join()));
      if (states.length === ids.length && states.every((s) => s === "live" || s === "unavailable"))
        break;
      await wait(1000);
    }
    const before = await Promise.all(ids.map((id) => media(tile(id)).catch(() => null)));
    await wait(2900);
    const after = await Promise.all(ids.map((id) => media(tile(id)).catch(() => null)));
    let ok = 0;
    for (const [index, id] of ids.entries()) {
      const a = before[index],
        b = after[index];
      const success =
        a &&
        b &&
        b.muted &&
        !b.paused &&
        b.id === id.slice(3) &&
        b.frames > a.frames + 1 &&
        b.time > a.time &&
        b.width > 0 &&
        (await tile(id).locator(live).count()) === 1;
      if (success) {
        ok++;
        console.log(id, b.width + "×" + b.height, "+" + (b.frames - a.frames) + " frames · muted");
      } else console.log(id, "No verified playback", a, b);
    }
    assert.equal(ok, ids.length, "Each view needs advancing video and an accurate Live badge");
    const original = widgets;
    const first = tile(ids[0]);
    await first.locator(".open-tile").click();
    const dialog = page.getByRole("dialog");
    await dialog.locator(live + " iframe").waitFor({ timeout: 5000 });
    await wait(1800);
    const full = await media(dialog);
    assert(
      full.frames > after[0]!.frames && full.id === ids[0].slice(3),
      "Viewer should retain the playing camera",
    );
    await page.getByRole("button", { name: "Close viewer", exact: true }).click();
    await first.locator(live + " iframe").waitFor({ timeout: 5000 });
    await wait(1200);
    assert((await media(first)).frames > full.frames, "Playback should continue on the wall");
    assert.equal(widgets, original, "Expanding a tile must not request a new player");
    await page.getByRole("button", { name: "Pause updates", exact: true }).click();
    await page.locator(".widget-slot iframe").first().waitFor({ state: "detached", timeout: 6000 });
    assert.equal(context.pages().length, 1);
    assert.equal(connections, 0, "The test must never connect to a background helper");
    console.log(
      "Passed. All cameras advanced, detail playback stayed connected, pause released all players and no helper sockets opened.",
    );
  } finally {
    await close();
  }
}
void check().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message.split("\n")[0] : "Check failed");
  process.exitCode = 1;
});
