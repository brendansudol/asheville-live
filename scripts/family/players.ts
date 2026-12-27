import { chromium, type Frame, type Page } from "playwright";
import { setTimeout as wait } from "node:timers/promises";
import { coolDown, driveWait } from "../../src/lib/drive-load";
import { byId } from "../../src/data";
import { roadWidgetUrl } from "../../src/lib/model";
import { createQueue } from "../../src/lib/queue";
import { selectMarker, showVideo } from "../traffic/controls";
import { StartQueue } from "../traffic/pace";
import { playMedia, type Picture, type Segment } from "./media";

const publicHosts = new Set([
  "www.drivenc.gov",
  "drivenc.gov",
  "vds.nc.insight-atms.com",
  "maps.googleapis.com",
  "maps.gstatic.com",
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "maps.google.com",
  "www.gstatic.com",
  "ajax.googleapis.com",
]);
export function isPublicAsset(input: string) {
  try {
    const u = new URL(input);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      ((!u.port && publicHosts.has(u.hostname)) ||
        ((!u.port || u.port === "8887") && /^cf[as]se\d{1,3}\.services\.ncdot\.gov$/.test(u.hostname)))
    );
  } catch {
    return false;
  }
}
export class WrongCamera extends Error {}

export interface RoadView {
  id: number;
  signal: AbortSignal;
  picture: () => Picture;
  focused: () => boolean;
  status: (state: "queued" | "connecting", delay?: number) => void;
  segment: (chunk: Segment) => void;
}

export class PublicPlayers {
  private context?: Promise<Page>;
  private closeTimer?: NodeJS.Timeout;
  private preparing = createQueue(4);
  private gate = new StartQueue();
  private counter = 0;
  private readers = 0;
  private async launch() {
    // The image runs Chromium unprivileged inside its own container. Never
    // forward the deployment's environment or use a profile from the host.
    const container = process.env.AVL_IN_CONTAINER === "1";
    const browser = await chromium.launch({
      ...(container ? { executablePath: "/usr/bin/chromium" } : { channel: "chrome" }),
      headless: true,
      chromiumSandbox: !container,
      timeout: 35000,
      env: {
        PATH: process.env.PATH ?? "/usr/bin:/bin",
        HOME: container ? "/tmp" : (process.env.HOME ?? "/tmp"),
        LANG: "en_US.UTF-8",
      },
      args: [
        "--mute-audio",
        ...(container ? ["--renderer-process-limit=4"] : []),
        "--disable-background-timer-throttling",
        "--disable-renderer-backgrounding",
      ],
    });
    try {
      const ctx = await browser.newContext({
        acceptDownloads: false,
        serviceWorkers: "block",
        permissions: [],
        viewport: { width: 1200, height: 480 },
        deviceScaleFactor: 1,
      });
      await ctx.route("**/*", (route) => {
        const url = route.request().url();
        if (isPublicAsset(url)) return route.continue();
        if (process.env.ASHEVILLE_DEBUG === "1") console.log("Blocked host", new URL(url).host);
        return route.abort();
      });
      await ctx.routeWebSocket("**/*", (socket) => socket.close());
      if (process.env.ASHEVILLE_DEBUG === "1") {
        const events = new Set<string>();
        const report = (url: string, status: string) => {
          const host = new URL(url).hostname;
          const key = host + " " + status;
          if (events.has(key)) return;
          events.add(key);
          console.log("Player", key);
        };
        ctx.on("requestfailed", (r) => report(r.url(), r.failure()?.errorText ?? "failed"));
        ctx.on("response", (response) => {
          if (response.status() >= 400 || response.request().resourceType() === "xhr")
            report(response.url(), String(response.status()));
        });
      }
      ctx.on("response", (response) => {
        if (response.status() !== 429) return;
        coolDown(response.headers()["retry-after"]);
        this.gate.backoff(driveWait() / 1000);
      });
      // Group same-site frames on one visible surface, as on a regular wall.
      // This local document contains no scripts or user data. Fulfill it
      // in memory. Do not allow network requests to the loopback interface.
      const root = await ctx.newPage();
      const surface = "http://localhost/asheville-renderer";
      await root.route(
        surface,
        (route) => {
          if (route.request().frame() !== root.mainFrame()) return route.abort();
          return route.fulfill({
            contentType: "text/html",
            body: '<!doctype html><meta charset="utf-8"><style>body{margin:0;display:grid;grid-template-columns:repeat(4,600px);background:black;transform-origin:0 0;transform:scale(.5);width:2400px}iframe{border:0;width:600px;height:480px}</style><body></body>',
          });
        },
        { times: 1 },
      );
      await root.goto(surface);
      root.on("popup", (popup) => void popup.close().catch(() => {}));
      root.on("crash", () => void browser.close().catch(() => {}));
      root.on("framenavigated", (frame) => {
        if (frame === root.mainFrame() && root.url() !== surface) void browser.close().catch(() => {});
      });
      return root;
    } catch (error) {
      await browser.close();
      throw error;
    }
  }
  private shared() {
    clearTimeout(this.closeTimer);
    if (!this.context) {
      const opening = this.launch();
      this.context = opening;
      const clear = () => {
        if (this.context === opening) this.context = undefined;
      };
      void opening.then((page) => {
        page.once("close", clear);
      }, clear);
    }
    return this.context;
  }
  private async prepare(frame: Frame, url: string, view: RoadView, order: number) {
    const { signal, id, focused, status } = view;
    const valid = () => !signal.aborted && !frame.isDetached() && frame.url() === url;
    signal.throwIfAborted();
    status("connecting");
    const response = await frame.goto(url, { waitUntil: "commit", timeout: 60000 });
    if (!response?.ok() || !valid()) throw new Error("DriveNC did not open the camera map");

    const selected = await selectMarker(
      frame,
      id,
      [300, 240],
      async (ms, probe, delay = 375) => {
        const end = Date.now() + ms;
        while (valid() && Date.now() < end) {
          if (await probe()) return true;
          await wait(delay, undefined, { signal });
        }
        return false;
      },
      85000,
    );
    if (selected === "mismatch") throw new WrongCamera("Different DriveNC camera at this location");
    if (!selected || !valid()) throw new Error("No matching player");
    await this.gate.run(
      signal,
      focused,
      async () => {
        if (!valid()) throw new Error("Camera closed");
        status("connecting");
        if (!(await showVideo(frame, id))) throw new WrongCamera("Different player selected");
      },
      (time) => {
        if (time - Date.now() > 1200) status("queued", time - Date.now());
      },
      order,
    );
  }
  reprioritize() {
    this.gate.drain();
  }
  async run(view: RoadView) {
    const { id, signal, segment, picture } = view;
    const camera = byId.get("nc-" + id);
    if (!camera || camera.feed.kind !== "snapshot" || camera.feed.driveNC?.id !== id)
      throw new WrongCamera("Unknown road camera");
    const url = roadWidgetUrl(camera);
    const order = ++this.counter;
    this.readers++;
    let detach: (() => Promise<void>) | undefined;
    const close = () => {
      const release = detach;
      detach = undefined;
      if (release) void release().catch(() => {});
    };
    signal.addEventListener("abort", close, { once: true });
    try {
      const ready = await this.preparing(signal, async () => {
        while (driveWait() > 0) {
          const delay = driveWait();
          view.status("queued", delay);
          await wait(Math.min(delay, 65000), undefined, { signal });
        }
        const root = await this.shared();
        signal.throwIfAborted();
        // Attach a fresh official embed for this catalog ID. Detaching the
        // element closes just that player, leaving the other views untouched.
        const element = await root.evaluateHandle(() => {
          const child = document.createElement("iframe");
          child.allow = "autoplay; fullscreen";
          child.referrerPolicy = "strict-origin-when-cross-origin";
          document.body.append(child);
          return child;
        });
        detach = async () => {
          try {
            await element.evaluate((child) => child.remove());
          } finally {
            await element.dispose();
          }
        };
        signal.throwIfAborted();
        const frame = await element.contentFrame();
        if (!frame) throw new Error("Camera frame closed");
        await this.prepare(frame, url, view, order);
        return frame;
      });
      await (
        await ready.waitForFunction(
          (id) => {
            const v = document.getElementById(id + "-video_html5_api");
            if (!(v instanceof HTMLVideoElement)) return false;
            if (v.error) throw new Error("Video unavailable " + v.error.code);
            return (
              v.readyState >= 2 &&
              v.videoWidth > 0 &&
              !v.paused &&
              v.getVideoPlaybackQuality().totalVideoFrames >= 3
            );
          },
          id,
          { timeout: 70000, polling: 350 },
        )
      ).dispose();
      signal.throwIfAborted();
      if (ready.url() !== url) throw new WrongCamera("Page changed");
      await playMedia(ready, id, signal, picture, segment);
    } finally {
      signal.removeEventListener("abort", close);
      close();
      if (--this.readers === 0) {
        this.closeTimer = setTimeout(() => void this.close(), 3500);
        this.closeTimer.unref();
      }
    }
  }
  async close() {
    clearTimeout(this.closeTimer);
    const ctx = this.context;
    this.context = undefined;
    const current = await ctx?.catch(() => null);
    await current
      ?.context()
      .browser()
      ?.close()
      .catch(() => {});
  }
}
