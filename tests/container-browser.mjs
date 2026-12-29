// This file is streamed into the running container. It has only a generated
// catalog and disposable access record. Docker disables external networking.
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { existsSync, readFileSync } from "node:fs";

const { engines } = JSON.parse(readFileSync("/app/package.json", "utf8"));
assert.equal(process.versions.node.split(".")[0] + ".x", engines.node);
assert.ok(!existsSync("/app/week") && !existsSync("/app/tests") && !existsSync("/app/.env"));
const origin = "http://127.0.0.1";
const child = spawn(process.execPath, [".family/server.cjs"], {
  stdio: ["ignore", "ignore", "inherit"],
});
let browser;
try {
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null) throw Error("Server exited");
    const response = await fetch(origin + "/api/cameras").catch(() => null);
    if (response) {
      await response.body?.cancel();
      assert.equal(response.status, 401);
      break;
    }
    await delay(100);
  }
  const signIn = await fetch(origin + "/access", {
    method: "POST",
    redirect: "manual",
    headers: { origin },
    body: new URLSearchParams({ password: process.env.TEST_WALL_PASSWORD, next: "/" }),
  });
  assert.equal(signIn.status, 303);
  const cookie = signIn.headers.get("set-cookie").split(";")[0];
  const geo = await fetch(origin + "/api/cameras", { headers: { cookie } });
  assert.equal(geo.status, 200);
  const data = await geo.json();
  assert.equal(data.features.length, 142);
  assert.ok(data.features.every((f) => !f.properties.sample));
  browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    headless: true,
    chromiumSandbox: false,
    env: { PATH: process.env.PATH, HOME: "/tmp", LANG: "en_US.UTF-8" },
    args: ["--mute-audio", "--renderer-process-limit=4"],
  });
  const page = await browser.newPage({
    viewport: { width: 1950, height: 1300 },
    reducedMotion: "no-preference",
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.name));
  await page.route("**/*", (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== origin && u.protocol !== "blob:") return route.abort();
    if (u.pathname === "/api/weather") return route.fulfill({ json: null });
    if (u.pathname === "/api/frame")
      return route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="48"/>',
      });
    return route.continue();
  });
  const subscriptions = [];
  await page.routeWebSocket("**/api/roads/live", (ws) =>
    ws.onMessage((msg) => subscriptions.push(JSON.parse(msg).ids.length)),
  );
  // Network isolation usually sets navigator.onLine=false. Model an
  // offline -> online transition explicitly for consistent CI behavior.
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false }),
  );
  await page.goto(origin + "/traffic");
  await page.fill("input[name=password]", process.env.TEST_WALL_PASSWORD);
  await Promise.all([page.waitForNavigation(), page.click("button[type=submit]")]);
  await page.waitForSelector('main[data-playback="web"] .tile');
  assert.equal(await page.locator(".tile").count(), 8);
  const capability = await page.evaluate(async () => {
    const settings = {
      codec: "avc1.42E01F",
      width: 480,
      height: 270,
      bitrate: 228000,
      framerate: 9,
      latencyMode: "realtime",
      avc: { format: "avc" },
    };
    const supported = await VideoEncoder.isConfigSupported(settings);
    if (!supported.supported) return false;
    const canvas = document.createElement("canvas");
    canvas.width = 480;
    canvas.height = 270;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "navy";
    ctx.fillRect(0, 0, 480, 270);
    let bytes = 0;
    const encoder = new VideoEncoder({
      output(chunk) {
        bytes += chunk.byteLength;
      },
      error() {
        bytes = -1;
      },
    });
    encoder.configure(settings);
    const frame = new VideoFrame(canvas, { timestamp: 0 });
    encoder.encode(frame, { keyFrame: true });
    frame.close();
    await encoder.flush();
    encoder.close();
    return bytes > 0;
  });
  assert.equal(capability, true);
  await page.waitForFunction(
    () => document.querySelectorAll('.web-video[data-state="disconnected"]').length === 8,
  );
  assert.equal(subscriptions.length, 0);
  await page.evaluate(() => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    dispatchEvent(new Event("online"));
  });
  for (let i = 0; i < 50 && !subscriptions.includes(8); i++) await delay(100);
  assert.ok(subscriptions.includes(8), "Expected eight requested road views");
  assert.equal(errors.length, 0);
  assert.equal(
    (await (await fetch(origin + "/api/roads/status", { headers: { cookie } })).json()).cameras,
    0,
  );
  console.log(
    "Container passed. Gate, 142 test views, eight subscriptions after reconnect and a locally encoded H.264 frame.",
  );
} finally {
  if (browser) await browser.close();
  child.kill("SIGTERM");
}
