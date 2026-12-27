// Optional maintainer test. Visitors only open the website. Uses a new
// browser context. If password protected, unlock once and leave playback alone.
import { readFileSync } from "node:fs";
import { chromium, webkit, firefox } from "playwright";
import { setTimeout as wait } from "node:timers/promises";

function testUrl(value) {
  const url = new URL(value);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) && url.protocol !== "https:")
    throw new Error("Use an HTTPS deployment or a loopback server.");
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.hash ||
    url.search ||
    !["/", "/traffic", "/traffic/"].includes(url.pathname)
  )
    throw new Error("Pass the site origin or the /traffic link, without credentials.");
  return new URL("/traffic", url).href;
}

// Read a short-lived protected invitation through stdin only. Never put its
// value in process arguments, a screenshot, an exception or a test report.
function invitation() {
  try {
    const source = new URL(readFileSync(0, "utf8").trim());
    const key = source.searchParams.get("_vercel_share");
    if (
      source.protocol === "https:" &&
      source.hostname.endsWith(".vercel.app") &&
      !source.port &&
      !source.username &&
      !source.password &&
      !source.hash &&
      ["/", "/traffic", "/traffic/"].includes(source.pathname) &&
      source.searchParams.size === 1 &&
      key &&
      /^[A-Za-z0-9_-]{16,128}$/.test(key)
    ) {
      source.pathname = "/traffic";
      return source.href;
    }
  } catch {
    /* hide even malformed input */
  }
  throw new Error("Provide one Vercel guest link to the home page or /traffic on standard input.");
}
const passwordProtected = process.argv[2] === "--password-stdin";
const url =
  process.argv[2] === "--invite-stdin"
    ? invitation()
    : passwordProtected
      ? testUrl(process.argv[3])
      : testUrl(process.argv[2] ?? "http://127.0.0.1:37800");
const engine = process.env.TEST_BROWSER || "chromium";
const type = { chromium, chrome: chromium, webkit, firefox }[engine];
if (!type) throw new Error("TEST_BROWSER must be chromium, chrome, webkit or firefox.");
const timeout = Number(process.env.STARTUP_SECONDS ?? 360);
if (!Number.isFinite(timeout) || timeout <= 0 || timeout > 900)
  throw new Error("Invalid STARTUP_SECONDS");
const browser = await type.launch(engine === "chrome" ? { channel: "chrome" } : {});
const start = Date.now();
const elapsed = () => Math.round((Date.now() - start) / 1000);
const phone = process.env.PHONE === "1";
const page = await browser.newPage({
  viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 880 },
  hasTouch: phone,
  isMobile: phone && engine !== "firefox",
});
let unexpected = false;
let connections = 0;
page.on("request", (request) => {
  const u = new URL(request.url());
  if (
    u.pathname === "/api/traffic" ||
    u.hostname.endsWith("drivenc.gov") ||
    u.hostname.endsWith("services.ncdot.gov")
  )
    unexpected = true;
});
page.on("websocket", (ws) => {
  const socket = new URL(ws.url());
  if (socket.pathname !== "/api/roads/live") return;
  connections++;
  if (socket.host !== new URL(url).host || (url.startsWith("https:") && socket.protocol !== "wss:"))
    unexpected = true;
});
const read = () =>
  page.locator(".tile .web-video").evaluateAll((players) =>
    players.map((p) => {
      const v = p.querySelector("video");
      return {
        id: p.closest("[data-camera]").dataset.camera,
        live:
          p.dataset.state === "live" && v.muted && !v.paused && v.readyState >= 2 && v.videoWidth > 0,
        time: v.currentTime,
        frames: v.getVideoPlaybackQuality?.().totalVideoFrames ?? 0,
      };
    }),
  );
try {
  const response = await page
    .goto(url, { waitUntil: "domcontentloaded", timeout: 60000 })
    .catch(() => null);
  if (
    !response?.ok() ||
    new URL(page.url()).origin !== new URL(url).origin ||
    new URL(page.url()).searchParams.has("_vercel_share")
  )
    throw new Error("This site did not open directly. Check deployment access.");
  if (passwordProtected) {
    const form = page.locator('form[method="post"][action="/access"]');
    if (!(await form.isVisible())) throw new Error("Expected the family password form.");
    const password = readFileSync(0, "utf8").trim();
    if (password.length < 12 || password.length > 128)
      throw new Error("Supply the password through stdin.");
    try {
      await form.locator("input[name=password]").fill(password);
      await form.locator("button[type=submit]").click();
    } catch {
      throw new Error("Could not submit the family password.");
    }
    if (page.url() !== url) throw new Error("The wall did not unlock at its expected address.");
  }
  await page.locator('main[data-playback="web"]').waitFor({ timeout: 15000 });
  const target = await page.locator(".camera-grid .tile").count();
  if (
    target < 1 ||
    target > 8 ||
    target !== (await page.locator('.camera-grid .tile[data-camera^="nc-"]').count())
  )
    throw new Error("This check needs a preset of one to eight configured DriveNC cameras.");
  let last = -1;
  while (elapsed() < timeout) {
    const views = await read();
    const ready = views.filter((v) => v.live).length;
    if (last !== ready) console.log(elapsed() + "s", ready + " of " + target + " reporting video");
    last = ready;
    if (ready === target) break;
    await wait(1000);
  }
  const first = await read();
  await wait(3300);
  const later = await read();
  const moving = later.filter((v) => {
    const before = first.find((p) => p.id === v.id);
    return (
      v.live && before?.live && v.time > before.time && (v.frames === 0 || v.frames > before.frames)
    );
  });
  console.log(elapsed() + "s", moving.length + " of " + target + " playing muted with advancing frames");
  if (unexpected || !connections) throw new Error("Unexpected media origin or playback mode.");
  if (moving.length !== target) throw new Error("Some cameras did not advance in the allotted time.");
} finally {
  await browser.close();
}
