import "./use-fixtures";
import { test, expect, type Page } from "@playwright/test";
import { attachWindow } from "../scripts/traffic/widget";
import { roads } from "../src/data/roads";

// The real window driver runs on controlled pages. All outside traffic is intercepted.
async function setup(page: Page, baseURL: string) {
  const seen = { helpers: 0, widgets: 0, sockets: 0 };
  attachWindow(page, new URL(baseURL).origin);
  await page.route("**/api/traffic", (r) => {
    seen.helpers++;
    return r.fulfill({ json: { enabled: false } });
  });
  await page.routeWebSocket("**/api/traffic/live", (ws) => {
    seen.sockets++;
    ws.close();
  });
  await page.route("**/api/biltmore", (r) => r.fulfill({ json: { live: null } }));
  await page.route("**/api/weather", (r) => r.fulfill({ json: null }));
  await page.route("**/api/frame?*", (r) =>
    r.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="270"/>',
    }),
  );
  await page.route(/^https:\/\//, (r) => {
    const u = new URL(r.request().url());
    if (u.origin === new URL(baseURL).origin) return r.fallback();
    if (u.origin !== "https://www.drivenc.gov" || u.pathname !== "/Map/EmbeddedMap") return r.abort();
    seen.widgets++;
    const camera = roads.find(
      (r) => r[3] === Number(u.searchParams.get("lat")) && r[4] === Number(u.searchParams.get("lng")),
    );
    if (!camera) return r.abort();
    return r.fulfill({
      contentType: "text/html",
      body: `<!doctype html><html><body>
        <div class="gm-style"><div role="button" style="position:absolute;top:221px;left:286px;width:29px;height:35px"></div></div>
        <button class="showVideo" hidden>Show Video</button>
        <img class="cctvImage" alt="Preview" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='6' height='6'/%3E">
        <script>
        // A covered drive widget in a Retina app window reported device-pixel
        // inner dimensions, but placed its map marker in CSS pixels.
        Object.defineProperties(window,{innerWidth:{value:1200},innerHeight:{value:960}});
        const actual=${camera[0]}, id = actual===64002 ? 9999 : actual;
        if (navigator.maxTouchPoints > 0) Object.assign(document.querySelector("[role=button]").style, {top:'213.5px',left:'278px',width:'45px',height:'51px'});
        const button=document.querySelector(".showVideo");
        document.querySelector("[role=button]").onclick=()=>{
          button.hidden=false; button.dataset.cameraId=String(id);button.id="showVideo-"+id;
        };
        button.onclick=()=>{
          document.body.dataset.started="true";
          if(id===9999)throw new Error("Wrong camera started");
          const video=document.createElement("video");
          video.style.cssText="position:absolute;left:102px;top:133px;width:"+(id===64003?1500:395)+"px;height:222px";
          video.id=id+"-video_html5_api";video.muted=true;video.playsInline=true;
          document.body.appendChild(video);
          const cv=document.createElement("canvas");
          cv.width=320;cv.height=180;
          const ctx=cv.getContext("2d");
          setInterval(()=>{ctx.fillStyle=Date.now()%500<250?"green":"blue";ctx.fillRect(0,0,320,180)},95);
          video.srcObject=cv.captureStream(10);
          video.play();
        };
        </script></body></html>`,
    });
  });
  return seen;
}
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("the Retina window picks the right marker and reuses one official iframe through expansion", async ({
  page,
  baseURL,
}) => {
  const seen = await setup(page, baseURL!);
  await page.goto("/?cameras=nc-64001,mill-house,hilltop&layout=standard");
  await expect(page.locator("main")).toHaveAttribute("data-playback", "tab");
  const tile = page.locator('[data-camera="nc-64001"]');
  await expect(tile.locator(".widget-video")).toHaveAttribute("data-state", "live", { timeout: 12000 });
  await expect(page.locator(".widget-slot iframe")).toHaveCount(1);
  const frame = tile.locator("iframe");
  await expect(frame).toHaveAttribute("data-road", "nc-64001");
  await expect(frame).toHaveCSS("clip-path", /inset/);
  // Map controls can focus themselves as playback starts. A scrollable
  // wrapper shifted the entire picture to the left on small tiles.
  const offsets = await tile.locator(".widget-slot").evaluate((el) => {
    el.scrollTo(110, 70);
    return [el.scrollLeft, el.scrollTop];
  });
  expect(offsets).toEqual([0, 0]);
  await tile.locator(".open-tile").click();
  await expect(page.locator("dialog .widget-slot iframe")).toHaveCount(1);
  await expect(frame).toHaveCount(0);
  await button(page, "Expand viewer").click();
  await page.keyboard.press("Escape");
  await expect(frame).toHaveCount(1);
  await button(page, "Wall layout").click();
  await expect(page.locator(".video-mode")).toContainText("This window");
  await page.keyboard.press("Escape");
  await button(page, "Pause updates").click();
  await expect(frame).toHaveCount(0);
  expect(seen.widgets).toBe(1);
  expect(seen.sockets).toBe(0);
});

test("a widget with the wrong ID returns to its preview and can be retried or opened manually", async ({
  page,
  baseURL,
}) => {
  const seen = await setup(page, baseURL!);
  await page.goto("/?camera=nc-64002");
  await expect(page.locator("dialog .widget-video")).toHaveAttribute("data-state", "unavailable");
  await expect(page.locator("dialog img.frame")).toBeVisible();
  await expect(page.locator(".widget-slot iframe")).toHaveCount(0);
  await button(page, "Retry video").click();
  await expect.poll(() => seen.widgets).toBe(2);
  await button(page, "Manual player").click();
  await expect(page.locator("dialog.drive-window[open]")).toBeVisible();
  await expect(page.locator(".drive-screen iframe")).not.toHaveAttribute("data-road", /nc-/);
  expect(seen.sockets).toBe(0);
});

test("an out-of-frame rectangle never marks the camera live", async ({ page, baseURL }) => {
  await setup(page, baseURL!);
  await page.clock.install();
  await page.goto("/screen?camera=nc-64003");
  await expect(page.locator(".widget-slot iframe")).toBeAttached();
  await expect(page.locator(".widget-video")).toHaveAttribute("data-state", "connecting");
  await expect(page.frameLocator(".widget-slot iframe").locator("body")).toHaveAttribute(
    "data-started",
    "true",
  );
  await page.clock.fastForward(69000);
  await expect(page.locator(".widget-video")).toHaveAttribute("data-state", "retrying");
  await expect(page.locator(".widget-slot iframe")).toHaveCount(0);
});

test("only the two approved scenic embeds receive a muted Play click, independently of the road queue", async ({
  page,
  baseURL,
}) => {
  const seen = await setup(page, baseURL!);
  await page.addInitScript(() => {
    if (window === window.top)
      localStorage.setItem(
        "avl.widget-starts.v1",
        JSON.stringify(Array.from({ length: 8 }, (_, i) => Date.now() - i * 1800)),
      );
  });
  await page.route(/^https:\/\/live[12]\.brownrice\.com\/embed\/(demo1|demo2)$/, (r) =>
    r.fulfill({
      contentType: "text/html",
      body: `<!doctype html><style>body{margin:0}video{width:100%;height:100vh}button{position:absolute;top:0;left:0}</style>
    <video class="vjs-tech"></video><button class="vjs-big-play-button" aria-label="Play Video">Play Video</button>
    <script>
      const video=document.querySelector("video");
      document.querySelector("button").onclick=()=>{
        document.body.dataset.started=video.muted?"muted":"audio";
        const c=document.createElement("canvas");
        const paint=c.getContext("2d");
        setInterval(()=>{paint.fillStyle=Date.now()%600<300?"red":"blue";paint.fillRect(0,0,300,150)},100);
        video.srcObject=c.captureStream(10);
        video.play();
      };
    </script>`,
    }),
  );
  await page.goto("/?cameras=cascade,ridge,nc-64001&layout=fit");
  await expect(page.locator('.widget-video[data-state="live"]')).toHaveCount(2, { timeout: 12000 });
  for (const id of ["cascade", "ridge"]) {
    await expect(page.frameLocator('iframe[data-scenic="' + id + '"]').locator("body")).toHaveAttribute(
      "data-started",
      "muted",
    );
  }
  await expect(page.locator('[data-camera="nc-64001"] .widget-video')).toHaveAttribute(
    "data-state",
    "queued",
  );
  await page.locator('[data-camera="cascade"] .open-tile').click();
  await expect(page.locator('dialog iframe[data-scenic="cascade"]')).toHaveCount(1);
  await button(page, "Player controls").click();
  await expect(page.frameLocator("dialog iframe.player").locator("body")).not.toHaveAttribute(
    "data-started",
    /.+/,
  );
  expect(seen.widgets).toBe(0);
  expect(seen.sockets).toBe(0);
});

test("a 97-camera traffic wall queues only two maps before a start and cancels the queue on pause", async ({
  page,
  baseURL,
}) => {
  const seen = await setup(page, baseURL!);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/?category=Traffic&layout=fit");
  await expect(page.locator(".tile .widget-video")).toHaveCount(roads.length);
  await expect.poll(() => seen.widgets).toBe(2);
  await button(page, "Pause updates").click();
  await expect(page.locator(".widget-slot iframe")).toHaveCount(0);
  await expect(page.locator(".tile .widget-video")).toHaveCount(0);
  expect(seen.widgets).toBe(2);
  expect(seen.sockets).toBe(0);
});

// Serve the actual built wall under an HTTPS test origin. Every site request
// is intercepted locally. No DNS or external credentials are needed.
test("a hosted site uses its foreground viewer only on the configured origin", async ({
  page,
  baseURL,
}) => {
  const site = "https://wall.example.test";
  const other = "https://different.example.test";
  const seen = await setup(page, site);
  const observed: string[] = [];
  await page.route(/^https:\/\/(?:wall|different)\.example\.test\//, async (route) => {
    const u = new URL(route.request().url());
    observed.push(u.pathname);
    if (u.pathname === "/api/weather") return route.fulfill({ json: null });
    if (u.pathname === "/api/frame")
      return route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="440"/>',
      });
    if (u.pathname === "/api/traffic") return route.fulfill({ json: { enabled: true } });
    const response = await page.request.get(new URL(u.pathname + u.search, baseURL).href);
    await route.fulfill({ response });
  });
  await page.goto(other + "/?cameras=nc-64001");
  await expect(page.locator("main")).toHaveAttribute("data-playback", "manual");
  await expect(page.locator(".tile .play-road")).toHaveCount(1);
  await expect(page.locator(".widget-slot")).toHaveCount(0);
  await page.goto(site + "/?cameras=nc-64001");
  await expect(page.locator("main")).toHaveAttribute("data-playback", "tab");
  await expect(page.locator(".widget-video")).toHaveAttribute("data-state", "live", { timeout: 12500 });
  expect(seen.widgets).toBe(1);
  expect(observed.includes("/api/traffic")).toBe(false);
  expect(seen.sockets).toBe(0);
  await button(page, "Pause updates").click();
  await expect(page.locator(".widget-slot iframe")).toHaveCount(0);
});

test.describe("touch-capable viewer", () => {
  test.use({ hasTouch: true });
  test("the 45 by 51 center marker can start only its matching camera", async ({ page, baseURL }) => {
    const seen = await setup(page, baseURL!);
    await page.goto("/?cameras=nc-64001");
    await expect(page.locator(".widget-video")).toHaveAttribute("data-state", "live", {
      timeout: 12000,
    });
    expect(seen.widgets).toBe(1);
    expect(seen.sockets).toBe(0);
  });
});

test("the viewer releases offline players and reconnects only those still visible", async ({
  page,
  baseURL,
  context,
}) => {
  const seen = await setup(page, baseURL!);
  await page.goto("/?cameras=nc-64001");
  const player = page.locator(".widget-video");
  await expect(player).toHaveAttribute("data-state", "live", { timeout: 14000 });
  await context.setOffline(true);
  await expect(player).toHaveAttribute("data-state", "disconnected");
  await expect(page.locator(".widget-slot iframe")).toHaveCount(0);
  await context.setOffline(false);
  await expect(player).toHaveAttribute("data-state", "live", { timeout: 14000 });
  expect(seen.widgets).toBe(2);
  await context.setOffline(true);
  await button(page, "Pause updates").click();
  await context.setOffline(false);
  await expect(page.locator(".widget-video")).toHaveCount(0);
  expect(seen.sockets).toBe(0);
});

test("provider outages back off and resume on a visible wall, and Pause cancels the timer", async ({
  page,
  baseURL,
}) => {
  const seen = await setup(page, baseURL!);
  await page.clock.install();
  await page.goto("/?cameras=nc-64001");
  const player = page.locator(".widget-video");
  const frame = player.locator("iframe");
  const stall = async () => {
    await expect(frame).toHaveAttribute("data-cue", "play", { timeout: 8000 });
    await frame.evaluate((el) =>
      el.dispatchEvent(
        new CustomEvent("asheville-live:player", { detail: { id: "nc-64001", type: "stalled" } }),
      ),
    );
    await expect(player).toHaveAttribute("data-state", "retrying");
    await expect(frame).toHaveCount(0);
    await expect(player.locator(".tag")).toContainText("Retry");
  };
  await stall();
  await page.clock.fastForward(21_000);
  await stall();
  await page.clock.fastForward(90_000);
  expect(seen.widgets).toBe(2);
  await expect(player).toHaveAttribute("data-state", "retrying");
  await page.clock.fastForward(31_000);
  await expect(player).toHaveAttribute("data-state", "live", { timeout: 10000 });
  expect(seen.widgets).toBe(3);
  await stall();
  await expect(player.locator(".tag")).toContainText(/Retry ~[45]:/);
  await button(page, "Pause updates").click();
  await page.clock.fastForward(310_000);
  await expect(player).toHaveCount(0);
  expect(seen.widgets).toBe(3);
  expect(seen.sockets).toBe(0);
});
