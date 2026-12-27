import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { setTimeout as delay } from "node:timers/promises";
import { type Camera, hasRoadPlayer } from "../../src/lib/model";
import { boards } from "./boards";
import { StartQueue } from "./pace";
export { StartQueue } from "./pace";
export { schedule } from "../../src/lib/start-plan";

const listURL = "https://www.drivenc.gov/cctv";
const trace = (...args: unknown[]) => {
  if (process.env.ASHEVILLE_DEBUG === "1") console.log(new Date().toISOString().slice(11, 19), ...args);
};

export interface Source {
  page: Page;
  selector: string;
  dispose: () => void;
}

async function browser() {
  const options = { headless: true, chromiumSandbox: true, timeout: 18000 };
  if (process.env.CHROMIUM_PATH)
    return chromium.launch({ ...options, executablePath: process.env.CHROMIUM_PATH });
  try {
    return await chromium.launch(options);
  } catch {
    // A fresh checkout may have a system browser but no Playwright cache.
    return chromium.launch({ ...options, channel: "chrome" });
  }
}

type Board = {
  loading: Promise<Page>;
  users: number;
  reap?: NodeJS.Timeout;
};

export class Sources {
  private chrome?: Browser;
  private context?: Promise<BrowserContext>;
  private boards = new Map<string, Board>();
  private gate = new StartQueue();
  private order = 0;
  reprioritize() {
    this.gate.drain();
  }
  private reap?: NodeJS.Timeout;
  private starting: Promise<void> = Promise.resolve();

  private getContext() {
    clearTimeout(this.reap);
    this.context ??= browser()
      .then(async (b) => {
        this.chrome = b;
        b.once("disconnected", () => {
          if (this.chrome === b) {
            this.context = undefined;
            this.chrome = undefined;
            this.boards.clear();
          }
        });
        const context = await b.newContext({
          acceptDownloads: false,
          viewport: { width: 1460, height: 1600 },
          permissions: [],
        });
        context.on("response", (r) => {
          if (r.status() !== 429 || new URL(r.url()).hostname !== "www.drivenc.gov") return;
          const retry = r.headers()["retry-after"];
          const seconds = Number(retry) || Math.ceil((Date.parse(retry) - Date.now()) / 1000) || 20;
          this.gate.backoff(Math.max(10, seconds));
          trace("DriveNC requested a pause", seconds);
        });
        return context;
      })
      .catch((error) => {
        this.context = undefined;
        throw error;
      });
    return this.context;
  }

  private async load(url: string, county?: string, number = 1, search?: string) {
    const ctx = await this.getContext();
    const p = await ctx.newPage();
    p.setDefaultTimeout(12000);
    p.on("popup", (popup) => void popup.close().catch(() => {}));
    try {
      trace("Opening", county ?? new URL(url).hostname, number);
      const response = await p.goto(url, { waitUntil: "commit", timeout: 22000 });
      if (!response?.ok() || new URL(p.url()).origin !== new URL(url).origin)
        throw new Error("Page unavailable");
      if (url !== listURL) return p;
      await p.locator("button.showVideo").first().waitFor({ state: "attached", timeout: 25000 });
      const welcome = p.locator("#featureModal button.close").first();
      if (await welcome.isVisible()) await welcome.click();
      const previous = await p.locator("#cctvTable_info").innerText();
      if (search) {
        await p.locator("input[type=search][aria-controls=cctvTable]").fill(search);
      } else {
        await p.locator("button[data-id=listFilter-county]").click();
        await p.locator("div.open li").filter({ hasText: county! }).last().click();
        await p.keyboard.press("Escape");
      }
      await p.waitForFunction((text) => {
        const info = document.getElementById("cctvTable_info")?.textContent;
        return info && info !== text;
      }, previous);
      if (number > 1) {
        await p
          .locator("#cctvTable_paginate")
          .getByText(String(number), { exact: true })
          .first()
          .click();
        await p.waitForFunction(
          (start) =>
            document.getElementById("cctvTable_info")?.textContent?.includes("Showing " + start + " "),
          (number - 1) * 10 + 1,
        );
      }
      trace("Board ready", county ?? search, number);
      return p;
    } catch (error) {
      await p.close().catch(() => {});
      throw error;
    }
  }

  private async acquire(key: string, open: () => Promise<Page>, signal: AbortSignal) {
    clearTimeout(this.reap);
    let board = this.boards.get(key);
    if (!board) {
      // Stagger the first navigation of each new list. The pages then load in parallel.
      const loading = this.starting.then(open);
      this.starting = this.starting.then(() => delay(480));
      board = { loading, users: 0 };
      this.boards.set(key, board);
      loading.then(
        (page) => page.once("close", () => this.drop(key, board!)),
        () => this.drop(key, board!),
      );
    }
    clearTimeout(board.reap);
    board.users++;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      signal.removeEventListener("abort", release);
      if (--board.users === 0)
        board.reap = setTimeout(() => this.drop(key, board), key.startsWith("county:") ? 14000 : 0);
    };
    signal.addEventListener("abort", release, { once: true });
    if (signal.aborted) release();
    const page = await board.loading;
    signal.throwIfAborted();
    return { page, release };
  }

  private drop(key: string, board: Board) {
    if (this.boards.get(key) !== board) return;
    this.boards.delete(key);
    clearTimeout(board.reap);
    void board.loading.then((p) => p.close()).catch(() => {});
    if (!this.boards.size) this.reap = setTimeout(() => void this.close(), 15000);
  }

  async open(
    c: Camera,
    signal: AbortSignal,
    priority: () => boolean,
    starting: () => void,
    scheduled: (eta: number) => void,
  ): Promise<Source> {
    signal.throwIfAborted();
    if (c.feed.kind === "player" && c.feed.localVideo) {
      starting();
      // Some public embeds have a play button, even when muted. Preserve
      // the original player and let it negotiate the video format.
      const url = c.feed.player;
      const { page, release } = await this.acquire(c.id, () => this.load(url), signal);
      const selector = "video.vjs-tech";
      const player = page.locator(selector).first();
      await player.waitFor({ state: "visible", timeout: 18000 });
      signal.throwIfAborted();
      if (new URL(page.url()).origin !== new URL(url).origin) throw new Error("Unexpected page");
      const paused = await player.evaluate((v) => {
        const el = v as HTMLVideoElement;
        el.muted = true;
        return el.paused;
      });
      if (paused)
        await page
          .getByRole("button", { name: "Play Video", exact: true })
          .first()
          .click({ timeout: 10000 });
      return { page, selector, dispose: release };
    }
    if (c.feed.kind === "external" && c.feed.localVideo) {
      starting();
      const { page, release } = await this.acquire(c.id, () => this.load(c.source), signal);
      const selector = "video";
      const player = page.locator(selector).first();
      await player.waitFor({ state: "visible", timeout: 25000 });
      signal.throwIfAborted();
      if (new URL(page.url()).origin !== new URL(c.source).origin) throw new Error("Unexpected page");
      // Only externally hosted pages explicitly marked localVideo opt in.
      await player.evaluate(
        (v) => {
          const el = v as HTMLVideoElement;
          el.muted = true;
          if (el.paused) return el.play();
        },
        undefined,
        { timeout: 12000 },
      );
      return { page, selector, dispose: release };
    }
    if (!hasRoadPlayer(c) || c.feed.kind !== "snapshot" || !c.feed.driveNC)
      throw new Error("Unknown camera");
    const { id, code } = c.feed.driveNC;
    const position = ++this.order;
    const hint = boards.find(([, n, ids]) => n <= 5 && ids.includes(id));
    let board = hint
      ? await this.acquire(
          "county:" + hint[0] + ":" + hint[1],
          () => this.load(listURL, hint[0], hint[1]),
          signal,
        )
      : null;
    const target = "button#showVideo-" + id;
    if (!board || !(await board.page.locator(target).count())) {
      board?.release();
      board = await this.acquire("search:" + id, () => this.load(listURL, undefined, 1, code), signal);
    }
    const { page, release } = board;
    const selector = 'video[id="' + id + '-video_html5_api"]';
    const hide = page.locator("button#hideVideo-" + id);
    const show = page.locator(target);
    const dispose = () => {
      signal.removeEventListener("abort", dispose);
      void hide
        .evaluateAll((nodes) => {
          const b = nodes[0] as HTMLButtonElement | undefined;
          if (b && b.offsetWidth && !b.disabled && /hide video/i.test(b.innerText)) b.click();
        })
        .catch(() => {});
      release();
    };
    signal.addEventListener("abort", dispose, { once: true });
    signal.throwIfAborted();
    if (!(await show.count()) || !(await show.isEnabled())) throw new Error("Camera unavailable");
    await this.gate.run(
      signal,
      priority,
      async () => {
        signal.throwIfAborted();
        if (
          new URL(page.url()).origin !== new URL(listURL).origin ||
          !(await show.isVisible()) ||
          !(await show.isEnabled())
        )
          throw new Error("Camera unavailable");
        starting();
        trace("Show Video", id);
        await show.click({ timeout: 4500 });
        if (signal.aborted) dispose();
      },
      scheduled,
      position,
    );
    signal.throwIfAborted();
    return { page, selector, dispose };
  }

  async close() {
    clearTimeout(this.reap);
    for (const board of this.boards.values()) clearTimeout(board.reap);
    this.boards.clear();
    const current = this.context;
    this.context = undefined;
    const ctx = await current?.catch(() => null);
    await ctx
      ?.browser()
      ?.close()
      .catch(() => {});
  }
}
