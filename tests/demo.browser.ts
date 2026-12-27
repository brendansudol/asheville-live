import { expect, test } from "@playwright/test";
const requests = new Set<string>();
const errors: string[] = [];
test.beforeEach(async ({ page, baseURL }) => {
  requests.clear();
  errors.length = 0;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (message) => {
    if (message.type() === "error" && /Content Security Policy|hydration/i.test(message.text()))
      errors.push("Browser security or hydration error");
  });
  await page.route("**/*", (r) => {
    const u = new URL(r.request().url());
    if (u.origin === new URL(baseURL!).origin || u.protocol === "blob:" || u.protocol === "data:")
      return r.continue();
    requests.add(u.origin);
    if (u.origin === "https://tile.openstreetmap.org")
      return r.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#c8d4d5"/></svg>',
      });
    return r.abort();
  });
});
test.afterEach(async () => {
  expect(errors).toEqual([]);
  expect([...requests].filter((u) => u !== "https://tile.openstreetmap.org")).toEqual([]);
});
test("demo is local, with visible playback, pause, detail and keyboard navigation", async ({ page }) => {
  await page.goto("/");
  const first = page.locator('article[data-camera="ridge-dawn"]');
  await expect(page.locator("article.tile")).toHaveCount(16);
  await expect(page.locator(".sample-chip")).toBeVisible();
  await expect(first.locator("img.scene-media")).toBeVisible();
  await expect
    .poll(() => first.locator("img.scene-media").evaluate((el) => (el as HTMLImageElement).naturalWidth))
    .toBe(896);
  await expect(first.locator(".tag")).toHaveText("Demo");
  await expect(page.locator("article.tile img.scene-media").first()).toBeVisible();
  await page.getByRole("button", { name: "Pause updates" }).click();
  await expect(page.locator("article.tile .scene-media")).toHaveCount(0);
  await expect(first.locator(".frame")).toBeVisible();
  await page.getByRole("button", { name: "Resume updates" }).click();
  await first.locator(".open-tile").click();
  const viewer = page.getByRole("dialog");
  await expect(viewer).toBeVisible();
  await expect(viewer.locator("h2")).toHaveText("Morning on the ridge");
  await page.getByRole("button", { name: "Show preview" }).click();
  await expect(viewer.locator(".frame")).toBeVisible();
  await page.getByRole("button", { name: "Animate" }).click();
  await expect(viewer.locator(".scene-media")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(viewer.locator("h2")).toHaveText("Market Square");
  await page.keyboard.press("Escape");
  await expect(viewer).not.toBeVisible();
  expect(requests.size).toBe(0);
});
test("search, category, favorites, share links and the traffic preset", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Add to favorites.*Market Square/ }).click();
  await page.reload();
  await page.getByRole("button", { name: /Favorites/ }).click();
  await expect(page.locator("article.tile")).toHaveCount(1);
  await page.getByRole("button", { name: "Share view" }).click();
  const link = await page.getByLabel("View link").inputValue();
  expect(link).toContain("cameras=market");
  expect(link).not.toContain("saved");
  await page.goto("/traffic");
  await expect(page.locator(".fitted article.tile")).toHaveCount(4);
  await page.getByRole("button", { name: "City", exact: true }).click();
  await expect(page.locator("article.tile")).toHaveCount(4);
  await page.keyboard.press("/");
  await page.getByRole("searchbox").fill("uptown");
  await expect(page.locator("article.tile")).toHaveCount(1);
  await page.getByRole("searchbox").fill("missing");
  await expect(page.getByText("No matching cameras")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.locator("article.tile")).toHaveCount(16);
  expect(requests.size).toBe(0);
});
test("map keeps its selection, attribution and location links", async ({ page }) => {
  await page.goto("/?camera=market");
  await page.getByRole("button", { name: "Show on map" }).click();
  await expect(page.locator(".leaflet-marker-icon").first()).toBeVisible();
  await expect(page.locator(".map-card strong")).toHaveText("Market Square");
  await expect(page.locator(".leaflet-control-attribution")).toContainText("OpenStreetMap");
  await expect(page).toHaveURL(/pin=market/);
  await page.getByRole("button", { name: "View Market Square" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".map-card")).toBeVisible();
  await page.getByRole("button", { name: "Fit results" }).click();
  await expect(page.locator(".map-card")).toHaveCount(0);
  await expect(page.locator(".map-row")).toHaveCount(16);
});
test("reduced motion, layout controls and small screens", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator(".frame").first()).toBeVisible();
  await expect(page.locator(".scene-media")).toHaveCount(0);
  await page.getByRole("button", { name: "Wall layout" }).click();
  await page.getByRole("button", { name: "Fit wall", exact: true }).click();
  await expect(page.locator(".camera-grid.fitted")).toBeVisible();
  for (const width of [1440, 1024, 820, 761, 615, 390, 340, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const fits = [
              ...document.querySelectorAll(".topbar button,.local-time,.sample-chip,.categories button"),
            ].every((el) => {
              const box = el.getBoundingClientRect();
              return box.left >= 0 && box.right <= innerWidth + 1;
            });
            const brand = document.querySelector(".wordmark")!.getBoundingClientRect();
            const demo = document.querySelector(".sample-chip")!.getBoundingClientRect();
            return (
              fits &&
              brand.right + 4 <= demo.left &&
              document.documentElement.scrollWidth <= innerWidth + 1
            );
          }),
        {
          message: "Horizontal overflow at width " + width,
        },
      )
      .toBe(true);
  }
});

test("plain Next always serves examples, including server APIs and single views", async ({
  page,
  request,
}) => {
  const geo = await request.get("/api/cameras");
  expect(
    (await geo.json()).features.every((f: { properties: { sample: boolean } }) => f.properties.sample),
  ).toBe(true);
  for (const path of ["/api/weather", "/api/biltmore", "/river.html", "/api/frame?id=nc-64001"]) {
    expect((await request.get(path)).status()).toBe(404);
  }
  await page.goto("/screen?camera=market");
  await expect(page.locator(".scene-media")).toBeVisible();
  await page.goto("/");
  await page.keyboard.press("Shift+?");
  await expect(page.getByRole("dialog")).toContainText("illustrations");
  await expect(page.getByRole("dialog")).not.toContainText("DriveNC");
});
