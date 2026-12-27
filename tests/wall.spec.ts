import "./use-fixtures";
import { test, expect, type Page } from "@playwright/test";
import { cameras } from "../src/data";

// These tests keep live providers out of the loop. Run check:feeds for network checks.
test.beforeEach(async ({ page }) => {
  await page.route("**/api/biltmore", (r) => r.fulfill({ json: { live: null } }));
  await page.route("**/api/weather", (r) =>
    r.fulfill({
      json: { temp: 56, summary: "Partly Cloudy", night: false, at: new Date().toISOString() },
    }),
  );
  await page.route("**/api/frame?*", (r) =>
    r.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="270"><rect width="100%" height="100%" fill="navy"/></svg>',
    }),
  );
  await page.route(/^https:\/\//, (r) =>
    r.request().resourceType() === "document"
      ? r.fulfill({ contentType: "text/html", body: "<p>Test player</p>" })
      : r.abort(),
  );
  await page.goto("/");
  await expect(page.locator(".weather")).toContainText("56");
});
const button = (p: Page, name: string) => p.getByRole("button", { name, exact: true });
const tile = (p: Page, id: string) => p.locator('[data-camera="' + id + '"]');
const open = async (p: Page, id: string) => tile(p, id).locator(".open-tile").click();
test("wall supports search, filters and returning to the selected camera", async ({ page }) => {
  await expect(page.locator(".tile")).toHaveCount(cameras.length);
  await page.keyboard.press("/");
  const search = page.getByRole("searchbox");
  await expect(search).toBeFocused();
  await search.fill("Juniper I240");
  await expect(page.locator(".tile")).toHaveCount(1);
  await open(page, "nc-64003");
  await expect(page.getByRole("dialog")).toContainText("Watch on DriveNC");
  await expect(page).toHaveURL(/camera=nc-64003/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(search).toHaveValue("Juniper I240");
  await button(page, "Clear search").click();
  await button(page, "Filter and sort").click();
  await button(page, "Live video").click();
  await expect(page.locator(".tile")).toHaveCount(
    cameras.filter((c) => c.feed.kind === "player" || c.provider === "NCDOT").length,
  );
  await button(page, "Traffic").click();
  await expect(page.locator(".tile")).toHaveCount(cameras.filter((c) => c.provider === "NCDOT").length);
  await button(page, "Filter and sort").click();
  await button(page, "Direct players").click();
  await expect(page.getByText("No matching cameras")).toBeVisible();
  await button(page, "Clear filters").click();
  await expect(page.locator(".tile")).toHaveCount(cameras.length);
});
test("stars, density and paused playback survive navigation", async ({ page }) => {
  await tile(page, "square").locator(".star").click();
  await button(page, "Wall layout").click();
  await button(page, "Compact").click();
  await page.reload();
  await expect(tile(page, "square").locator(".star")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("main")).toHaveAttribute("data-density", "compact");
  await button(page, "Pause updates").click();
  await expect(page.locator("iframe")).toHaveCount(0);
  await button(page, "Resume updates").click();
  await expect(page.locator("iframe").first()).toBeAttached();
  expect(await page.locator("iframe").count()).toBeLessThanOrEqual(4);
  await page
    .getByRole("button", { name: /Favorites/ })
    .first()
    .click();
  await expect(page.locator(".tile")).toHaveCount(1);
  await tile(page, "square").locator(".star").click();
  await expect(page.getByText("No favorites yet")).toBeVisible();
  await button(page, "Explore cameras").click();
});
test("opt-in playback runs all compatible tiles and resets on reload", async ({ page }) => {
  await page.goto("/?layout=fit&type=Direct+players");
  const players = page.locator(".tile iframe, .tile .partner-stream");
  const supported = cameras.filter((c) => c.feed.kind === "player" && c.feed.wall).length;
  await expect(players).toHaveCount(4);
  await button(page, "Wall layout").click();
  const limit = page.getByRole("group", { name: "Simultaneous videos" });
  await limit.getByRole("button", { name: "One" }).click();
  await expect(players).toHaveCount(1);
  await limit.getByRole("button", { name: "All" }).click();
  await expect(players).toHaveCount(supported);
  await page.getByRole("switch", { name: "Autoplay video" }).click();
  await expect(players).toHaveCount(0);
  await page.getByRole("switch", { name: "Autoplay video" }).click();
  await expect(players).toHaveCount(supported);
  await page.reload();
  await expect(players).toHaveCount(4);
});
test("deep links, stepper and large viewer", async ({ page }) => {
  await page.goto("/?camera=square");
  await expect(page.getByRole("dialog")).toHaveAccessibleName("Central Square");
  await button(page, "Show snapshot").click();
  await expect(page.locator("dialog img")).toBeVisible();
  await button(page, "Play video").click();
  await expect(page.locator("dialog iframe")).toBeAttached();
  await button(page, "Expand viewer").click();
  await button(page, "Fit viewer").click();
  await button(page, "Next camera").click();
  await expect(page.getByRole("dialog")).toHaveAccessibleName(cameras[1].name);
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("dialog")).toHaveAccessibleName(cameras[0].name);
  await button(page, "Close viewer").click();
  await expect(page).not.toHaveURL(/camera=/);
});
test("map clusters, viewport list, selected pin and viewer are connected", async ({ page }) => {
  await button(page, "Map").click();
  await expect(page.locator(".cluster-pin").first()).toBeVisible();
  const old = await page.locator(".map-row").count();
  await page.locator(".cluster-pin").first().click();
  await expect.poll(() => page.locator(".map-row").count()).toBeLessThan(old);
  await button(page, "Fit results").click();
  await expect(page.locator(".map-row")).toHaveCount(cameras.length);
  await page.locator(".single-pin").first().click();
  await expect(page.locator(".map-card")).toBeVisible();
  await button(page, "Open").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await button(page, "Show on map").click();
  await expect(page.locator(".map-card")).toBeVisible();
  await button(page, "Dismiss pin").click();
  await button(page, "Show all").click();
  await expect(page.locator(".map-row")).toHaveCount(cameras.length);
});
test("camera outage does not affect neighbors or hide source", async ({ page }) => {
  await page.route("**/api/frame?id=nc-64001*", (r) => r.fulfill({ status: 503, body: "" }));
  await page.reload();
  await expect(tile(page, "nc-64001")).toContainText("Feed unavailable");
  await expect(tile(page, "square").locator("img")).toBeVisible();
  await open(page, "nc-64001");
  await expect(page.getByRole("link", { name: "Watch on DriveNC" })).toHaveAttribute(
    "href",
    /camera-64001$/,
  );
});
test("the visible map area becomes a shareable camera wall", async ({ page }) => {
  await page.goto("/?view=map&pin=summit");
  await expect(page.locator(".marker.picked")).toHaveAccessibleName(/Blue Summit/);
  const area = button(page, "View area on wall");
  await expect(area).toBeVisible();
  const subset = await page.locator(".map-row").count();
  expect(subset).toBeGreaterThan(1);
  expect(subset).toBeLessThan(cameras.length);
  await area.click();
  await expect(page.locator(".tile")).toHaveCount(subset);
  await expect(page).toHaveURL(/bbox=/);
  await page.reload();
  await expect(page.locator(".tile")).toHaveCount(subset);
  await expect(tile(page, "summit")).toBeVisible();
  await button(page, "Map area").click();
  await expect(page.locator(".tile")).toHaveCount(cameras.length);
  await button(page, "Filter and sort").click();
  await button(page, "Video + snapshots").click();
  await expect(page.locator(".tile")).toHaveCount(
    cameras.filter((c) => c.feed.kind !== "external").length,
  );
  await expect(page.locator(".link-preview a")).toHaveCount(0);
});
test("the tour advances through filtered results and stops on demand", async ({ page }) => {
  await page.clock.install();
  await page.goto("/?category=Water&camera=creek");
  const pool = cameras.filter((c) => c.category === "Water");
  const next = pool[(pool.findIndex((c) => c.id === "creek") + 1) % pool.length];
  await button(page, "Tour").click();
  await page.clock.fastForward(20500);
  await expect(page.getByRole("dialog")).toHaveAccessibleName(next.name);
  await button(page, "Stop tour").click();
  await page.clock.fastForward(25000);
  await expect(page.getByRole("dialog")).toHaveAccessibleName(next.name);
});
test("phone and tablet fit the screen", async ({ page }) => {
  for (const width of [
    320, 375, 390, 451, 570, 650, 760, 761, 800, 820, 834, 900, 960, 1024, 1101, 1200, 1480,
  ]) {
    await page.setViewportSize({ width, height: 855 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      "Overflow at " + width,
    ).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "square");
  await button(page, "Show on map").click();
  await expect(page.locator(".map-card")).toBeVisible();
  await button(page, "Open").click();
  await expect(page.getByRole("dialog")).toHaveAccessibleName("Central Square");
});
test("fit mode makes every camera visible at once on desktop", async ({ page }) => {
  await button(page, "Wall layout").click();
  await button(page, "Fit wall").click();
  await expect(page).toHaveURL(/layout=fit/);
  await expect(page.locator(".fitted")).toHaveAttribute("data-mini", "tiny");
  const body = page.locator(".camera-grid");
  await expect
    .poll(() => body.evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight))
    .toBe(true);
  await expect(page.locator(".tile").last()).toBeInViewport();
  const playRoad = tile(page, "nc-64001").locator(".play-road");
  await expect(playRoad).toBeVisible();
  await playRoad.click();
  await expect(page.getByRole("dialog")).toHaveAccessibleName("DriveNC · Orchard & Hill");
  await button(page, "Close DriveNC").click();
  await open(page, "nc-64001");
  await expect(page.getByRole("dialog")).toHaveAccessibleName("Orchard & Hill");
  await button(page, "Close viewer").click();
  await expect(page.locator("dialog")).toHaveCount(0);
  await button(page, "Fullscreen").click();
  await expect(page.locator("main")).toHaveClass(/theater/);
  await button(page, "Exit fullscreen").click();
  await button(page, "Wall layout").click();
  await button(page, "Standard").click();
  await expect(page.locator(".fitted")).toHaveCount(0);
  await page.goto("/?layout=fit");
  await expect(page.locator(".fitted")).toBeVisible();
  await page.goto("/");
  await expect(page.locator("main")).toHaveAttribute("data-density", "standard");
});
test("each partner has an inline wall player and persistent linked source credit", async ({ page }) => {
  const partners = cameras.filter((c) => c.feed.kind === "player" && c.feed.partner);
  expect(partners).toHaveLength(14);
  await page.goto("/?cameras=" + partners.map((c) => c.id).join(",") + "&layout=fit");
  await button(page, "Wall layout").click();
  await page
    .getByRole("group", { name: "Simultaneous videos" })
    .getByRole("button", { name: "All" })
    .click();
  await button(page, "Wall layout").click();
  await expect(page.locator(".tile .partner-stream")).toHaveCount(12);
  await expect(page.locator(".tile iframe")).toHaveCount(2);
  const credits = async () => {
    for (const c of partners) {
      const credit = tile(page, c.id).locator(".player-credit a").first();
      await expect(credit).toBeVisible();
      await expect(credit).toHaveAttribute("href", c.source);
    }
  };
  await credits();
  await button(page, "Pause updates").click();
  await expect(page.locator(".tile .partner-stream, .tile iframe")).toHaveCount(0);
  await credits();
  await button(page, "Resume updates").click();
  await open(page, "hilltop");
  await expect(page.getByRole("dialog").getByRole("link", { name: "OpenCCTV" })).toHaveAttribute(
    "href",
    /opencctv/,
  );
});

test("inline players retain credit in the detail view and on the map", async ({ page }) => {
  await page.goto("/?cameras=mill-house,forest-hut&layout=fit");
  await open(page, "mill-house");
  await expect(page.locator("dialog .partner-stream video")).toBeAttached();
  await expect(page.locator("dialog .player-credit a")).toHaveAttribute(
    "href",
    /^https:\/\/sources\.example\.org\/earthcam/,
  );
  await button(page, "Show on map").click();
  await expect(page.locator(".map-card")).toContainText("Mill House");
  await expect(page.locator(".map-card .player-credit a")).toHaveAttribute("href", /earthcam/);
  await page.keyboard.press("Shift+?");
  await expect(page.getByRole("dialog")).toHaveAccessibleName("About this wall");
  await expect(page.getByRole("link", { name: /GeoJSON/ })).toHaveAttribute("href", "/api/cameras");
});

test("DriveNC players stay attached when pinned, enlarged, filtered or viewed on the map", async ({
  page,
}) => {
  let loads = 0;
  await page.route("https://www.drivenc.gov/Map/EmbeddedMap?*", (request) => {
    loads++;
    return request.fulfill({ contentType: "text/html", body: "<button>Show Video</button>" });
  });
  await page.goto("/?type=DriveNC+players");
  await expect(page.locator(".tile")).toHaveCount(cameras.filter((c) => c.provider === "NCDOT").length);
  await expect(page.locator("iframe")).toHaveCount(0);
  const first = tile(page, "nc-64001");
  const second = tile(page, "nc-64003");
  await first.locator(".play-road").click();
  await expect(page.getByRole("dialog")).toContainText("Select the blue camera");
  await expect(first.frameLocator("iframe").getByRole("button")).toBeVisible();
  await button(page, "Pin to wall").click();
  await expect(first.locator("iframe")).toBeVisible();
  await second.locator(".play-road").click();
  await expect(second.frameLocator("iframe").getByRole("button")).toBeVisible();
  await button(page, "Pin to wall").click();
  await button(page, "Show pinned · 2").click();
  await expect(page.locator(".tile")).toHaveCount(2);
  await first.locator(".open-tile").click();
  await button(page, "Expand video").click();
  await button(page, "DriveNC controls").click();
  await button(page, "View video").click();
  await button(page, "Camera details").click();
  await expect(page.getByRole("dialog")).toContainText("DriveNC camera 64001");
  await button(page, "Play video").click();
  await expect(button(page, "DriveNC controls")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await button(page, "Back to results").click();
  await page.getByRole("searchbox").fill("Juniper");
  await expect(first).toBeHidden();
  await expect(second).toBeVisible();
  await button(page, "Clear search").click();
  await button(page, "Map").click();
  await expect(page.locator(".map-layout")).toBeVisible();
  await button(page, "Camera wall").click();
  await expect(first).toBeVisible();
  await first.locator(".unpin").click();
  await expect(second.locator("iframe")).toBeVisible();
  await expect(first.locator("iframe")).toHaveCount(0);
  expect(loads).toBe(2);
  await button(page, "Pause updates").click();
  await expect(page.locator(".road-monitor")).toHaveCount(0);
});
test("DriveNC from the viewer releases its dialog and fits a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 750 });
  await open(page, "nc-64001");
  await button(page, "Play video").click();
  await expect(page.locator("dialog[open]")).toHaveCount(1);
  await expect(page.locator(".drive-window")).toBeVisible();
  const box = await page.locator(".drive-window").boundingBox();
  expect(box!.width).toBeLessThan(390);
  expect(box!.height).toBeLessThan(750);
  await button(page, "Reload DriveNC map").click();
  await button(page, "Close DriveNC").click();
  await expect(page.locator(".road-monitor")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe("");
  await expect(tile(page, "nc-64001").locator("img")).toBeVisible();
});
test("the meadow and hilltop have inline players, a source link and no desktop handoff", async ({
  page,
}) => {
  await page.goto("/?cameras=hilltop,meadow&layout=fit");
  await expect(page.locator(".tile")).toHaveCount(2);
  await expect(tile(page, "hilltop").locator("iframe")).toHaveAttribute(
    "src",
    "https://opencctv.org/embed/example",
  );
  await expect(tile(page, "hilltop").getByRole("link", { name: "OpenCCTV" })).toHaveAttribute(
    "href",
    /example$/,
  );
  await expect(tile(page, "meadow").locator(".partner-stream video")).toBeAttached();
  await expect(tile(page, "meadow").locator(".player-credit a")).toHaveAttribute(
    "href",
    "https://sources.example.org/meadow",
  );
  await open(page, "meadow");
  await expect(page.locator("dialog .partner-stream video")).toBeAttached();
  await expect(page.locator("dialog .source")).toContainText("ResortCams");
  await button(page, "Next camera").click();
  await expect(page.locator("dialog .player-credit a").last()).toHaveAttribute("href", /example/);
  await expect(page.locator("dialog iframe")).toHaveAttribute("src", /opencctv/);
  await button(page, "Close viewer").click();
  await expect(page.locator(".tile")).toHaveCount(2);
  await page.getByTitle("Show the full directory").click();
  await expect(page.locator(".tile")).toHaveCount(cameras.length);
});

async function localFixture(page: Page) {
  const opened: string[] = [],
    closed: string[] = [];
  await page.route("**/api/traffic", (route) => route.fulfill({ json: { enabled: true } }));
  await page.routeWebSocket("**/api/traffic/live", (socket) => {
    let id = "";
    socket.onMessage(async (data) => {
      const event = JSON.parse(data.toString());
      if (event.type !== "view") return;
      id = event.id;
      opened.push(id);
      socket.send(JSON.stringify({ state: "queued", eta: Date.now() + 20000 }));
    });
    socket.onClose(() => closed.push(id));
  });
  return { opened, closed };
}

test("visible local traffic starts without a click, survives expansion and stops with pause or map", async ({
  page,
}) => {
  const { opened, closed } = await localFixture(page);
  await page.goto("/?category=Traffic");
  const tiles = page.locator(".tile .local-video");
  await expect.poll(() => opened.length).toBeGreaterThan(4);
  const started = await tiles.count();
  await expect.poll(() => opened.length).toBe(started);
  expect(new Set(opened).size).toBe(started);
  expect(started).toBeLessThan(25);
  await expect(page.locator(".road-monitor")).toHaveCount(0);
  await open(page, "nc-64001");
  await expect(page.locator("dialog .local-video")).toBeVisible();
  await expect(page.locator("dialog .local-video .tag")).toContainText("~");
  await button(page, "Close viewer").click();
  await expect(tiles).toHaveCount(started);
  expect(closed).toHaveLength(0);
  await button(page, "Pause updates").click();
  await expect.poll(() => closed.length).toBe(started);
  await expect(tiles).toHaveCount(0);
  await button(page, "Resume updates").click();
  await expect.poll(() => opened.length).toBe(started * 2);
  await button(page, "Map").click();
  await expect.poll(() => closed.length).toBe(started * 2);
  await expect(tiles).toHaveCount(0);
});

test("scrolling retires sessions, and reduced motion and saved limits are respected", async ({
  page,
}) => {
  const { opened, closed } = await localFixture(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?category=Traffic");
  const first = tile(page, "nc-64001");
  await expect(first.locator("img")).toBeVisible();
  await button(page, "Wall layout").click();
  await expect(page.getByRole("switch", { name: "Autoplay video" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  expect(opened).toHaveLength(0);
  await page.getByRole("switch", { name: "Autoplay video" }).click();
  await page
    .getByRole("group", { name: "Simultaneous videos" })
    .getByRole("button", { name: "One" })
    .click();
  await page.keyboard.press("Escape");
  await expect(first.locator(".local-video")).toBeVisible();
  await expect.poll(() => opened).toContain("nc-64001");
  await page.evaluate(() => window.scrollTo(0, 2000));
  await expect.poll(() => closed).toContain("nc-64001");
  await expect(page.locator(".local-video")).toHaveCount(1);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.reload();
  await expect(page.locator(".local-video")).toHaveCount(1);
  await button(page, "Wall layout").click();
  await page
    .getByRole("group", { name: "Simultaneous videos" })
    .getByRole("button", { name: "All" })
    .click();
  await expect.poll(() => page.locator(".local-video").count()).toBeGreaterThan(4);
  await page.reload();
  await button(page, "Wall layout").click();
  await expect(
    page.getByRole("group", { name: "Simultaneous videos" }).getByRole("button", { name: "All" }),
  ).toHaveAttribute("aria-pressed", "true");
});

test("opening a road link cold starts its live viewer once local capability arrives", async ({
  page,
}) => {
  const { opened, closed } = await localFixture(page);
  await page.goto("/?camera=nc-64002&category=Traffic");
  const media = page.locator("dialog .local-video");
  await expect(media).toHaveCount(1);
  await expect.poll(() => opened).toEqual(["nc-64002"]);
  await button(page, "Show snapshot").click();
  await expect(media).toHaveCount(0);
  await expect.poll(() => closed).toEqual(["nc-64002"]);
  await button(page, "Play video").click();
  await expect.poll(() => opened).toEqual(["nc-64002", "nc-64002"]);
  await button(page, "Manual player").click();
  await expect(media).toHaveCount(0);
  await expect(page.locator(".road-monitor")).toHaveCount(1);
});

test("all traffic cameras can join a fit wall and release every connection", async ({ page }) => {
  const { opened, closed } = await localFixture(page);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/?category=Traffic&layout=fit");
  const roads = cameras.filter((c) => c.provider === "NCDOT");
  await expect(page.locator(".tile .local-video")).toHaveCount(roads.length);
  await expect.poll(() => new Set(opened).size, { timeout: 14000 }).toBe(roads.length);
  expect(opened.slice().sort()).toEqual(roads.map((c) => c.id).sort());
  await button(page, "Pause updates").click();
  await expect.poll(() => closed.length).toBe(roads.length);
});

test("local public players and click-to-play sources use the same grid and detail handoff", async ({
  page,
}) => {
  const { opened } = await localFixture(page);
  await page.goto("/?cameras=mill-house,forest-hut,cascade,ridge&layout=fit");
  await expect.poll(() => opened.slice().sort()).toEqual(["cascade", "ridge"]);
  await open(page, "mill-house");
  await expect(page.locator("dialog .partner-stream video")).toBeAttached();
  await button(page, "Next camera").click();
  await button(page, "Next camera").click();
  await expect(page.locator("dialog .local-video")).toBeVisible();
  await expect(page.locator("dialog iframe")).toHaveCount(0);
  await button(page, "Player controls").click();
  await expect(page.locator("dialog iframe")).toHaveAttribute("src", /demo1/);
  await expect(page.locator("dialog .local-video")).toHaveCount(0);
});

test("fractional gutters never push selected cameras below the fit wall", async ({ page }) => {
  await localFixture(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?cameras=cascade,ridge,creek,stream,mill-house,forest-hut&layout=fit");
  await expect(page.locator(".tile")).toHaveCount(6);
  for (const width of [1440, 1390, 1400, 1672, 1536, 1222]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator(".tile").last()).toBeInViewport({ ratio: 0.99 });
    await expect(page.locator(".local-video")).toHaveCount(2);
    await expect(page.locator(".partner-stream")).toHaveCount(2);
  }
  await button(page, "Map").click();
  await expect(page).toHaveURL(/cameras=/);
});

test("ordinary tabs prepare a group, keep the players through pinning, and cancel cleanly", async ({
  page,
}) => {
  let opens = 0;
  await page.route("https://www.drivenc.gov/Map/EmbeddedMap?*", (r) => {
    opens++;
    return r.fulfill({
      contentType: "text/html",
      body: `<button onclick="this.textContent='Started'">Show Video</button>`,
    });
  });
  await page.goto("/?category=Traffic");
  await button(page, "Set up 4 videos").click();
  await expect(page.locator(".setup-map")).toHaveCount(4);
  await expect(page.locator(".setup-map .drive-screen[inert]")).toHaveCount(0);
  const first = tile(page, "nc-64001");
  const video = first.frameLocator("iframe").getByRole("button");
  // Cross-origin frames report inner coordinates before the tile's CSS
  // transform. Click the actual screen-space center of the mock control.
  await expect(video).toBeVisible();
  await first.locator("dialog").evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((a) => a.finished));
  });
  const box = await first.locator("iframe").boundingBox();
  const center = await video.evaluate((element) => {
    const r = element.getBoundingClientRect();
    return { x: (r.x + r.width / 2) / innerWidth, y: (r.y + r.height / 2) / innerHeight };
  });
  expect(box).toBeTruthy();
  const x = box!.x + center.x * box!.width,
    y = box!.y + center.y * box!.height;
  await page.mouse.click(x, y);
  await expect(video).toHaveText("Started");
  await page
    .getByRole("button", { name: /Remove from setup/ })
    .last()
    .click();
  await expect(page.locator(".setup-map")).toHaveCount(3);
  await button(page, "Show on wall").click();
  await expect(page.locator(".camera-grid .tile:not([hidden])")).toHaveCount(3);
  await expect(page.locator(".setup-map")).toHaveCount(0);
  await expect(first.locator(".drive-screen[inert]")).toHaveCount(1);
  await expect(video).toHaveText("Started");
  await first.locator(".open-tile").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(video).toHaveText("Started");
  await button(page, "Close DriveNC").click();
  await expect(video).toHaveText("Started");
  expect(opens).toBe(4);
  await button(page, "Back to results").click();
  await button(page, "Set up next 4 videos").click();
  await expect(page.locator(".setup-map")).toHaveCount(4);
  await button(page, "Cancel").click();
  await expect(page.locator(".road-monitor")).toHaveCount(3);
  await expect(video).toHaveText("Started");
  await button(page, "Stop DriveNC").click();
  await expect(page.locator(".road-monitor")).toHaveCount(0);
});

test("group setup supports phones, closing with Escape, filtering and Pause", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 770 });
  await page.goto("/?category=Traffic");
  const setup = button(page, "Set up 2 videos");
  await setup.click();
  await expect(page.locator(".setup-map")).toHaveCount(2);
  await expect(page.locator(".setup-map iframe").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.locator(".road-monitor")).toHaveCount(0);
  await setup.click();
  await button(page, "City").click();
  await expect(page.locator(".road-monitor")).toHaveCount(0);
  await button(page, "Traffic").click();
  await setup.click();
  await button(page, "Pause updates").click();
  await expect(page.locator(".road-monitor")).toHaveCount(0);
});

test("a traffic bookmark works on a new phone and Share keeps the same link", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/traffic");
  await expect(page.locator(".tile")).toHaveCount(8);
  await expect(page.locator(".camera-grid")).toHaveClass(/fitted/);
  await button(page, "Share view").click();
  const url = await page.getByRole("textbox", { name: "View link" }).inputValue();
  expect(new URL(url).pathname).toBe("/traffic");
  await expect(page.getByRole("dialog")).toContainText("8 cameras");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.locator('.applied button[title="Show the full directory"]').click();
  await expect(page.locator(".tile")).toHaveCount(cameras.length);
});

test("sharing favorites resolves local stars and omits private filter state", async ({ page }) => {
  await page.evaluate(() =>
    localStorage.setItem("avl.favorites.v1", JSON.stringify(["nc-64001", "nc-64003"])),
  );
  await page.goto("/?saved=1");
  await page.reload();
  await expect(page.locator(".tile")).toHaveCount(2);
  await button(page, "Share view").click();
  const href = await page.getByRole("textbox", { name: "View link" }).inputValue();
  const url = new URL(href);
  expect(url.searchParams.get("cameras")).toBe("nc-64001,nc-64003");
  expect(url.searchParams.has("saved")).toBeFalsy();
  await page.evaluate(() => localStorage.removeItem("avl.favorites.v1"));
  await page.goto(href);
  await page.reload();
  await expect(page.locator(".tile")).toHaveCount(2);
  await expect(page.locator(".tile .star[aria-pressed=true]")).toHaveCount(0);
});

test("controls fit between small phone and wide desktop widths", async ({ page }) => {
  for (const width of [
    320, 360, 390, 430, 640, 760, 761, 780, 820, 821, 870, 943, 960, 961, 998, 1009, 1040, 1100, 1101,
    1140, 1366,
  ]) {
    await page.setViewportSize({ width, height: 820 });
    const { right, maximum, overlap } = await page.evaluate(() => {
      const tools = document.querySelector(".toolbar .tools")!.getBoundingClientRect();
      const categories = document.querySelector(".toolbar .categories")!.getBoundingClientRect();
      return {
        right: tools.right,
        maximum: window.innerWidth,
        overlap:
          tools.left < categories.right - 1 &&
          tools.top < categories.bottom - 1 &&
          tools.bottom > categories.top + 1,
      };
    });
    expect(right, "controls at " + width).toBeLessThanOrEqual(maximum + 1);
    expect(overlap, "categories at " + width).toBeFalsy();
  }
});
