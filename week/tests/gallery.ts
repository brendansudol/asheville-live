// Exercise a local production build with generated frames. No sign-in or private store is needed.
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium, firefox, webkit, type Browser } from "playwright-core";
import { unzipSync } from "fflate";
import sharp from "sharp";
import { availableUntil } from "../lib/calendar";
import { sampleCalendar } from "../lib/sample";
const { FIRST, slots } = sampleCalendar;
import { sampleWeek } from "../demo/fixtures";

const url = "http://127.0.0.1:37943";
const preview = process.argv.includes("--preview");
const scene =
  '<svg xmlns="http://www.w3.org/2000/svg" width="896" height="504" viewBox="0 0 896 504"><rect width="100%" height="100%" fill="#748585"/><path d="M0 230L100 200 240 360 560 230 896 170 V504H0Z" fill="#374747"/></svg>';
async function verify(b: Browser, kind: string, sampleFrame: Buffer) {
  const ctx = await b.newContext({
    viewport: { width: 1310, height: 968 },
    timezoneId: "America/New_York",
    acceptDownloads: true,
  });
  // Verify the real local production handlers before installing the sample routes.
  const response = await ctx.request.get(url);
  assert.equal(response.status(), 200);
  const policy = response.headers()["content-security-policy"] || "";
  assert.match(policy, /frame-ancestors 'none'/);
  assert.doesNotMatch(policy, /unsafe-eval/);
  for (const [res, code] of [
    [await ctx.request.get(url + "/api/status"), 503],
    [await ctx.request.get(url + "/api/image?id=market&t=0"), 404],
    [await ctx.request.post(url + "/api/control"), 404],
  ] as const) {
    assert.equal(res.status(), code);
    assert.match(res.headers()["cache-control"] ?? "", /private, no-store/);
  }
  const manifest = await ctx.request.get(url + "/illustrations/status.json");
  assert.equal(manifest.status(), preview ? 200 : 404);
  if (preview) {
    const { plan, log, runUrl } = await manifest.json();
    assert.equal(plan.demo, true);
    assert.equal(log.run, undefined);
    assert.equal(runUrl, undefined);
    assert.ok(
      plan.roster.every((c: { url: string }) => c.url.startsWith("sample://")),
    );
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  let sample = sampleWeek(preview ? 56 : 0, () => sampleFrame.length);
  const issues: string[] = [];
  page.on("pageerror", (e) => issues.push(e.message.slice(0, 130)));
  await ctx.route("**/*", (r) => {
    const { origin, pathname } = new URL(r.request().url());
    if (
      origin !== url ||
      (preview && /^\/(api|\.well-known)\//.test(pathname))
    ) {
      issues.push("Unexpected network request");
      return r.abort();
    }
    return r.continue();
  });
  if (!preview) {
    await ctx.route("**/api/status", (r) => r.fulfill({ json: sample }));
    await ctx.route("**/api/image?*", (r) =>
      r.fulfill({ contentType: "image/webp", body: sampleFrame }),
    );
  }
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("article.camera img");
  const posters = page.locator(".poster");
  assert.equal(await posters.count(), 9);
  if (preview) await page.getByRole("button", { name: /Test set/ }).click();
  assert.equal(
    await page
      .getByRole("button", { name: /Test set/ })
      .getAttribute("aria-pressed"),
    "true",
  );
  const assertWidth = async () =>
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1,
      ),
    );
  for (const w of [1350, 920, 721, 575, 393, 320]) {
    await page.setViewportSize({ width: w, height: 758 });
    await assertWidth();
    await posters.first().click();
    await page.waitForSelector("dialog[open] img");
    assert.equal(await page.locator("dialog[open] img").count(), 1);
    assert(
      await page
        .locator("dialog")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await page.getByRole("button", { name: "Close", exact: true }).click();
  }
  await page.setViewportSize({ width: 1190, height: 900 });
  await page.getByRole("button", { name: "Latest" }).click();
  if (!preview) {
    await page.getByText(/first weekly photos/).waitFor();
    sample = sampleWeek(56, () => sampleFrame.length);
  }
  await page.getByRole("button", { name: "Refresh" }).click();
  await page.locator(".camera img").first().waitFor();
  assert.equal(await page.locator(".camera img").count(), 8);
  const day = page.getByRole("button", { name: "Photos for Jan 15" });
  assert.match(await day.innerText(), /Mon/);
  assert.equal(await page.locator(".run .tag").innerText(), "Demo");
  await day.click();
  await page.getByRole("button", { name: /Open Market Square/ }).click();
  assert.match(await page.locator("dialog .mono").innerText(), /49 \/ 49/);
  await page.keyboard.press("ArrowLeft");
  assert.match(await page.locator("dialog .mono").innerText(), /48 \/ 49/);
  await page.getByRole("button", { name: "Next photo" }).click();
  assert.match(await page.locator("dialog .mono").innerText(), /49 \/ 49/);
  await page.keyboard.press("Escape");
  await page.locator("dialog").waitFor({ state: "detached" });
  const getting = page.waitForEvent("download");
  await page.getByRole("button", { name: /Export CSV/ }).click();
  const csv = await getting;
  assert.equal(csv.suggestedFilename(), "asheville-week.csv");
  const buf = await readFile(await csv.path());
  assert.equal(
    buf.toString().trim().split("\n").length,
    Object.keys(sample.log.batches).reduce(
      (n, k) => n + (k !== "0" ? sample.log.batches[k].length : 0),
      1,
    ),
  );
  const downloading = page.waitForEvent("download", { timeout: 24000 });
  await page.getByRole("button", { name: /Save day/ }).click();
  const z = await downloading;
  assert.equal(z.suggestedFilename(), "asheville-2024-01-15.zip");
  const unzipped = unzipSync(new Uint8Array(await readFile(await z.path())));
  assert.equal(Object.keys(unzipped).length, 213);
  const m = JSON.parse(new TextDecoder().decode(unzipped["photos.json"]));
  assert.equal(m.entries.length, 212);
  assert(
    m.entries.every(
      (e: { url: string; credit: string; name: string; bytes: number }) =>
        e.url.startsWith("sample://") &&
        e.credit &&
        unzipped[e.name].length === e.bytes,
    ),
  );
  if (preview) {
    const frame = await sharp(unzipped[m.entries[0].name]).metadata();
    assert.deepEqual(
      [frame.format, frame.width, frame.height],
      ["webp", 896, 504],
    );
    assert.deepEqual(issues, []);
    console.log(
      kind,
      "Static preview, six widths, detail, CSV, 212 illustrated frames in a ZIP, no API or external requests",
    );
    await ctx.close();
    return;
  }
  await page.getByRole("button", { name: /How it works/ }).click();
  await page.getByText(/lifetime/).waitFor();
  sample = sampleWeek(slots.length, () => sampleFrame.length);
  await page.getByRole("button", { name: "Refresh" }).click();
  await page.locator(".tag").filter({ hasText: "Complete" }).waitFor();
  await page.getByRole("button", { name: "Photos for Jan 21" }).click();
  await assertWidth();
  // At the first midnight cutoff, the oldest set disappears but history remains.
  sample = { ...sample, now: availableUntil(FIRST) };
  await page.getByRole("button", { name: "Refresh" }).click();
  await page.getByText(/Some photos have expired/).waitFor();
  await page.getByRole("button", { name: /Test set/ }).click();
  assert.equal(await page.locator(".camera img").count(), 0);
  assert.deepEqual(issues, []);
  console.log(
    kind,
    "6 widths, mobile controls, detail, day selection, history, keyboard, CSV, ZIP with credits, last day, no page errors",
  );
  await ctx.close();
}

async function main() {
  const choices = process.argv.slice(2).filter((x) => x !== "--preview");
  if (!choices.length) choices.push("chrome");
  const server = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "-H",
      "127.0.0.1",
      "-p",
      "37943",
    ],
    {
      env: {
        NODE_ENV: "production",
        NEXT_TELEMETRY_DISABLED: "1",
        AVL_WEEK_CONFIG: "",
        AVL_WEEK_CONFIG_FILE: "",
        VERCEL: "0",
      },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  try {
    let ready = false;
    server.stdout.on("data", (c) => {
      if (c.toString().toLowerCase().includes("ready")) ready = true;
    });
    const sampleFrame = await sharp(Buffer.from(scene)).webp().toBuffer();
    for (let i = 0; i < 90 && !ready && server.exitCode === null; i++)
      await delay(200);
    assert(ready, "Run npm run build and free port 37943 before testing.");
    for (const kind of choices) {
      assert(
        ["chrome", "chromium", "webkit", "firefox"].includes(kind),
        "Unknown browser",
      );
      const engine =
        kind === "webkit" ? webkit : kind === "firefox" ? firefox : chromium;
      const browser = await engine.launch({
        headless: true,
        ...(engine === chromium ? { chromiumSandbox: true } : {}),
        ...(kind === "chrome" ? { channel: "chrome" } : {}),
      });
      try {
        await verify(browser, kind, sampleFrame);
      } finally {
        await browser.close();
      }
    }
  } finally {
    if (server.exitCode === null) server.kill("SIGTERM");
  }
}
void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
