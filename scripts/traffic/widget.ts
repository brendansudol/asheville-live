import { selectMarker, showVideo, type Until } from "./controls";
// Only the wall's own visible window uses this driver. An ordinary browser or
// Vercel build never starts it. Providers handle their own authorization and media.
import type { ElementHandle, Frame, Page } from "playwright";
import { setTimeout as wait } from "node:timers/promises";
import { byId } from "../../src/data";
import { hasPlayButton, roadWidgetUrl } from "../../src/lib/model";

type Update = "ready" | "live" | "stalled" | "unavailable";
const mapOrigin = "https://www.drivenc.gov";
export function widgetFor(id: string, url: string) {
  const camera = byId.get(id);
  if (
    !camera ||
    camera.feed.kind !== "snapshot" ||
    !camera.feed.driveNC ||
    roadWidgetUrl(camera) !== url
  )
    return null;
  return camera.feed.driveNC.id;
}

const scenicEmbeds = new Map([...byId.values()].filter(hasPlayButton).map((c) => [c.feed.player, c.id]));
type Notify = (type: Update, rect?: number[]) => Promise<void>;
type Active = () => boolean;
async function openMap(
  frame: Frame,
  host: ElementHandle,
  code: number,
  active: Active,
  until: Until,
  notify: Notify,
) {
  // A Retina app window can report a physical-pixel innerWidth in a
  // covered frame. Its map pins and the iframe element share CSS pixels.
  const center = await host.evaluate((el) =>
    el instanceof HTMLIFrameElement ? [el.clientWidth / 2, el.clientHeight / 2] : null,
  );
  if (!center) return false;
  const match = await selectMarker(frame, code, center, until);
  if (match !== true) return match;
  await notify("ready");
  const queued = await until(
    88000,
    () =>
      host.evaluate(
        (el) =>
          el instanceof HTMLIFrameElement && el.isConnected && el.getAttribute("data-cue") === "play",
      ),
    250,
  );
  if (!active() || !queued) return false;
  return showVideo(frame, code);
}

async function openScenic(frame: Frame, until: Until) {
  return until(18000, () =>
    frame.evaluate(() => {
      const video = document.querySelector("video.vjs-tech");
      if (!(video instanceof HTMLVideoElement)) return false;
      video.muted = true;
      video.playsInline = true;
      if (!video.paused) return true;
      const play = document.querySelector("button.vjs-big-play-button");
      if (
        !(play instanceof HTMLButtonElement) ||
        !play.offsetWidth ||
        play.disabled ||
        !/^play video$/i.test((play.getAttribute("aria-label") || play.innerText).trim())
      )
        return false;
      play.click();
      return true;
    }),
  );
}

async function monitor(frame: Frame, code: number | null, active: Active, update: Notify) {
  let previous = 0;
  let lastSent = 0;
  let deadline = Date.now() + 60000;
  let lastBox = "";
  while (active()) {
    if (Date.now() > deadline) return await update("stalled");
    const sample = await frame.evaluate((id) => {
      const v = id
        ? document.getElementById(id + "-video_html5_api")
        : document.querySelector("video.vjs-tech");
      if (!(v instanceof HTMLVideoElement)) return null;
      if (v.error) return "offline";
      if (!v.muted) v.muted = true;
      if (id && v.paused && v.readyState >= 2) void v.play().catch(() => {});
      const b = v.getBoundingClientRect();
      if (v.paused || v.readyState < 2 || !v.videoWidth || !b.width || !b.height) return null;
      return {
        frame: v.getVideoPlaybackQuality().totalVideoFrames || v.currentTime,
        rect: [b.left, b.top, b.width, b.height].map(Math.round),
      };
    }, code);
    if (sample === "offline") return await update("stalled");
    if (sample && sample.frame > previous) {
      if (previous > 0 && (Date.now() - lastSent > 5100 || sample.rect.join() !== lastBox)) {
        await update("live", sample.rect);
        lastBox = sample.rect.join();
        lastSent = Date.now();
      }
      previous = sample.frame;
      deadline = Date.now() + 18000;
    }
    await wait(lastSent ? 1850 : 650);
  }
}

export function attachWindow(page: Page, origin: string) {
  const ownPage = () => {
    const u = new URL(page.url());
    return u.origin === origin && (u.pathname === "/" || u.pathname === "/screen");
  };
  const activate = async () => {
    if (!ownPage()) return;
    await page.evaluate((origin) => {
      if (
        location.origin !== origin ||
        !["/", "/screen"].includes(location.pathname) ||
        !document.querySelector('meta[name="asheville-live"][content="1"]')
      )
        return;
      document.body.dataset.viewer = "window";
      window.dispatchEvent(new Event("asheville-live:window"));
    }, origin);
  };
  page.on("domcontentloaded", () => void activate().catch(() => {}));
  const running = new WeakSet<Frame>();
  const frameReady = async (frame: Frame) => {
    if (frame.parentFrame() !== page.mainFrame() || !ownPage() || running.has(frame)) return;
    const src = frame.url();
    const road = src.startsWith(mapOrigin + "/Map/EmbeddedMap?");
    if (!road && !scenicEmbeds.has(src)) return;
    const attr = road ? "data-road" : "data-scenic";
    const host = await frame.frameElement();
    const id = await host.evaluate(
      (element, { origin, attr }) => {
        if (
          location.origin !== origin ||
          document.body.dataset.viewer !== "window" ||
          !document.querySelector('meta[name="asheville-live"][content="1"]') ||
          !(element instanceof HTMLIFrameElement) ||
          !element.closest(".widget-slot[inert]")
        )
          return null;
        return element.getAttribute(attr);
      },
      { origin, attr },
    );
    const code = id && road ? widgetFor(id, src) : null;
    // Manual controls, wrong IDs and other frames remain untouched.
    if (!id || !(road ? code : scenicEmbeds.get(src) === id)) {
      await host.dispose();
      return;
    }
    running.add(frame);
    const active = () => !page.isClosed() && !frame.isDetached() && frame.url() === src && ownPage();
    const update = async (type: Update, rect?: number[]) => {
      if (!active()) return;
      await host.evaluate(
        (el, detail) => {
          if (
            el instanceof HTMLIFrameElement &&
            el.isConnected &&
            el.getAttribute(detail.attr) === detail.id
          )
            el.dispatchEvent(new CustomEvent("asheville-live:player", { detail }));
        },
        { attr, id, type, rect },
      );
    };
    try {
      // Cross-origin widgets can have throttled animation clocks while a
      // preview covers them. Use a single, bounded wait in the viewer process.
      const until = async (ms: number, probe: () => Promise<boolean>, interval = 340) => {
        const limit = Date.now() + ms;
        while (active() && Date.now() < limit) {
          if (await probe()) return true;
          await wait(interval);
        }
        return false;
      };
      const started = code
        ? await openMap(frame, host, code, active, until, update)
        : await openScenic(frame, until);
      if (!active()) return;
      if (started === "mismatch") return await update("unavailable");
      if (!started) return await update("stalled");
      await monitor(frame, code, active, update);
    } catch (error) {
      if (active()) {
        if (process.env.ASHEVILLE_DEBUG === "1" && error instanceof Error) {
          console.log(
            "Window player",
            id,
            error.name,
            error.message
              .split("\n")[0]
              .replace(/https?:\/\/\S+/g, "<address>")
              .slice(0, 145),
          );
        }
        await update("stalled");
      }
    } finally {
      running.delete(frame);
      await host.dispose().catch(() => {});
    }
  };
  page.on("framenavigated", (frame) => void frameReady(frame).catch(() => {}));
}
