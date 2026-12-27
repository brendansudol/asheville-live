import type { LiveStatus } from "./local-video";
import { roadWidgetUrl, hasPlayButton, type Camera } from "./model";
import { schedule } from "./start-plan";

const storageKey = "avl.widget-starts.v1";
// A slow or unavailable media server can take minutes to recover. Only a
// visible, ID-matched road player can keep retrying at the longest interval.
const recoveryDelays = [20_000, 120_000, 300_000, 900_000];
const sessions = new Map<string, Widget>();
type Box = [number, number, number, number];
type Host = {
  slot: HTMLElement;
  detail: boolean;
  update: (status: LiveStatus, eta?: number) => void;
};

export function validPicture(box: unknown): box is Box {
  if (!Array.isArray(box) || box.length !== 4 || !box.every(Number.isFinite)) return false;
  const [left, top, width, height] = box;
  return (
    left >= 0 && top >= 0 && width >= 160 && height >= 90 && left + width <= 601 && top + height <= 481
  );
}

// Only timestamps are shared. Changing filters or reloading the wall should
// never cause a burst of new Show Video clicks.
let starts: number[] = [];
function historyOfStarts(now: number) {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    if (Array.isArray(saved))
      starts = [...new Set(starts.concat(saved.filter(Number.isSafeInteger)))].sort((a, b) => a - b);
  } catch {
    /* Private windows can disable storage. */
  }
  starts = starts.filter((t) => t > now - 65000 && t <= now).slice(-8);
  return starts;
}

// React mounts and removes a whole grid in one commit. Recompute the queue
// once the commit finishes, so pausing cannot start the next cameras while
// earlier tiles are still being removed.
let pendingPlan = false;
function afterCommit() {
  if (pendingPlan) return;
  pendingPlan = true;
  queueMicrotask(() => {
    pendingPlan = false;
    plan();
  });
}

let wake: number | undefined;
let granting = false;
function plan() {
  window.clearTimeout(wake);
  if (document.hidden || !sessions.size) return;
  const now = Date.now();
  const jobs = Array.from(sessions.values())
    .filter((s) => s.waiting)
    .sort(
      (a, b) =>
        Number(b.detail) - Number(a.detail) ||
        Number(b.ready) - Number(a.ready) ||
        Number(a.recovering) - Number(b.recovering),
    );
  if (!jobs.length) return;
  const eta = schedule(historyOfStarts(now), jobs.length, now);
  // Prepare a small number of maps just before their turn. In particular a
  // fit wall must never load every map when first opened.
  let slots = 2 - jobs.filter((job) => job.mounted).length;
  for (const [index, job] of jobs.entries()) {
    if (!job.mounted && slots > 0 && now >= job.earliest && eta[index] <= now + 6500) {
      slots--;
      job.prepare();
    }
    job.estimate(eta[index], now);
  }
  const candidate = jobs.find((job) => job.ready);
  if (candidate && eta[0] <= now && !granting) {
    granting = true;
    const start = () => {
      const at = Date.now();
      if (document.hidden || !candidate.ready || sessions.get(candidate.c.id) !== candidate) return;
      if (schedule(historyOfStarts(at), 1, at)[0] > at) return;
      starts = [...starts, at].slice(-8);
      try {
        localStorage.setItem(storageKey, JSON.stringify(starts));
      } catch {
        /* In-memory budget still applies. */
      }
      candidate.start();
    };
    const grant = navigator.locks
      ? navigator.locks.request(storageKey, start)
      : Promise.resolve().then(start);
    void grant
      .catch(() => candidate.fail())
      .finally(() => {
        granting = false;
        plan();
      });
  }
  wake = window.setTimeout(plan, 400);
}

type Phase = "queued" | "loading" | "ready" | "starting" | "live" | "retry" | "failed";

// Keep a single iframe per camera. A connected move preserves the provider's
// own document and live stream when the user expands a tile or closes the dialog.
class Widget {
  private hosts = new Set<Host>();
  private frame?: HTMLIFrameElement;
  private phase: Phase = "queued";
  private status: LiveStatus = "queued";
  private eta?: number;
  private rect?: Box;
  private failures = 0;
  private liveSince = 0;
  private timer?: number;
  private observer = new ResizeObserver(() => this.fit());
  earliest = Date.now() + 340;
  constructor(readonly c: Camera) {}
  get recovering() {
    return this.failures > 0;
  }
  get waiting() {
    return (
      !hasPlayButton(this.c) &&
      (this.phase === "queued" || this.phase === "loading" || this.phase === "ready")
    );
  }
  get mounted() {
    return !!this.frame;
  }
  get ready() {
    return this.phase === "ready";
  }
  get detail() {
    return !!this.current()?.detail;
  }
  private current() {
    const visible = [...this.hosts].filter((host) => host.slot.isConnected);
    return visible.find((host) => host.detail) ?? visible[0];
  }
  add(host: Host) {
    this.hosts.add(host);
    if (hasPlayButton(this.c) && this.phase === "queued") this.prepare();
    else this.place();
    host.update(this.status, this.eta);
    afterCommit();
    return () => {
      this.hosts.delete(host);
      if (this.hosts.size) this.place();
      else {
        sessions.delete(this.c.id);
        this.stop();
      }
      afterCommit();
    };
  }
  private state(status: LiveStatus, eta?: number) {
    if (status === this.status && this.eta === eta) return;
    this.status = status;
    this.eta = eta;
    for (const host of this.hosts) host.update(status, eta);
  }
  estimate(eta: number, now: number) {
    if (!this.mounted || eta - now > 1800) this.state("queued", eta - now > 1200 ? eta : undefined);
    else this.state("connecting");
  }
  private deadline(delay: number) {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.stalled(), delay);
  }
  prepare() {
    if (this.phase !== "queued" || !this.current()) return;
    this.phase = "loading";
    const iframe = (this.frame = document.createElement("iframe"));
    iframe.title = this.c.name + " · " + this.c.provider + " live player";
    iframe.tabIndex = -1;
    iframe.setAttribute("aria-hidden", "true");
    iframe.allow = "autoplay; fullscreen";
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    if (hasPlayButton(this.c)) {
      // Both public scenic embeds have their own Play button. They do not
      // consume a DriveNC queue slot or request a map.
      iframe.dataset.scenic = this.c.id;
      iframe.src = this.c.feed.player;
      this.phase = "starting";
      this.state("connecting");
    } else {
      iframe.dataset.road = this.c.id;
      iframe.src = roadWidgetUrl(this.c);
    }
    iframe.addEventListener("asheville-live:player", this.receive);
    this.deadline(78000);
    this.place();
  }
  start() {
    if (!this.ready || !this.frame?.contentWindow) return;
    this.phase = "starting";
    this.state("connecting");
    this.deadline(66000);
    this.frame.dataset.cue = "play";
  }
  private receive = (event: Event) => {
    if (
      !this.frame ||
      event.target !== this.frame ||
      !(event instanceof CustomEvent) ||
      event.detail?.id !== this.c.id
    )
      return;
    const { type, rect } = event.detail;
    if (type === "unavailable") this.fail();
    else if (type === "stalled") this.stalled();
    else if (type === "ready" && this.phase === "loading") {
      this.phase = "ready";
      this.deadline(90000);
      plan();
    } else if (
      type === "live" &&
      (this.phase === "starting" || this.phase === "live") &&
      validPicture(rect)
    ) {
      if (this.phase !== "live") this.liveSince = Date.now();
      // A long-running healthy stream can recover from a later, unrelated
      // interruption. Brief bursts of frames do not reset the backoff.
      if (Date.now() - this.liveSince >= 60000) this.failures = 0;
      this.phase = "live";
      this.rect = rect;
      this.fit();
      this.state("live");
      this.deadline(24500);
    }
  };
  private place() {
    this.observer.disconnect();
    const host = this.current();
    if (!this.frame || !host) return;
    const slot = host.slot as HTMLElement & { moveBefore(node: Node, before: Node | null): void };
    if (!this.frame.isConnected) slot.appendChild(this.frame);
    else if (this.frame.parentElement !== slot) slot.moveBefore(this.frame, null);
    this.observer.observe(slot);
    this.fit();
  }
  private fit() {
    const host = this.current(),
      frame = this.frame;
    if (!host || !this.rect || !frame) return;
    const { clientWidth: w, clientHeight: h } = host.slot;
    if (!w || !h) return;
    const [x, y, width, height] = this.rect;
    const scale = (host.detail ? Math.min : Math.max)(w / (width - 2), h / (height - 2));
    frame.style.transform =
      "scale(" + scale + ") translate(" + (-x - width / 2) + "px," + (-y - height / 2) + "px)";
    frame.style.clipPath =
      "inset(" +
      (y + 1) +
      "px " +
      (frame.clientWidth + 1 - x - width) +
      "px " +
      (frame.clientHeight + 1 - y - height) +
      "px " +
      (x + 1) +
      "px)";
  }
  private stop() {
    clearTimeout(this.timer);
    this.observer.disconnect();
    this.frame?.removeEventListener("asheville-live:player", this.receive);
    this.frame?.remove();
    this.frame = undefined;
    this.rect = undefined;
  }
  private stalled() {
    // Never keep selecting an unrecognized map or a changed scenic embed.
    // An explicit identity mismatch goes directly to fail() in receive().
    const matchedRoad = !hasPlayButton(this.c) && (this.phase === "starting" || this.phase === "live");
    if (this.recovering && !matchedRoad) return this.fail();
    const delay = recoveryDelays[Math.min(this.failures, recoveryDelays.length - 1)];
    this.stop();
    this.failures++;
    this.phase = "retry";
    this.state("retrying", Date.now() + delay);
    this.timer = window.setTimeout(() => this.queue(), delay);
    plan();
  }
  fail() {
    this.stop();
    this.phase = "failed";
    this.state("unavailable");
    plan();
  }
  restart() {
    this.failures = 0;
    this.queue();
  }
  private queue() {
    this.stop();
    this.phase = "queued";
    this.state("queued");
    this.earliest = Date.now();
    if (hasPlayButton(this.c)) this.prepare();
    plan();
  }
}

export function watchWidget(c: Camera, host: Host) {
  let current = sessions.get(c.id);
  if (!current) {
    current = new Widget(c);
    sessions.set(c.id, current);
  }
  return current.add(host);
}
export function restartWidget(id: string) {
  sessions.get(id)?.restart();
}
// Players living under inert tile covers can still take programmatic focus and
// scroll their host page. Restore only the automatic frame's focus transition.
// Manual controls, normal navigation and user scrolling keep native behavior.
export function keepWallPosition() {
  let reveal = 0;
  let former: HTMLElement | null = null;
  let lostAt = 0;
  const record = (e: FocusEvent) => {
    if (e.target instanceof HTMLElement && !(e.target instanceof HTMLIFrameElement)) {
      former = e.target;
      lostAt = performance.now();
    }
  };
  const cancel = () => cancelAnimationFrame(reveal);
  const onBlur = () => {
    const frame = document.activeElement;
    if (!(frame instanceof HTMLIFrameElement) || !frame.closest(".widget-slot[inert]")) return;
    const x = window.scrollX,
      y = window.scrollY;
    const origin = performance.now() - lostAt < 90 ? former : null;
    cancel();
    reveal = requestAnimationFrame(() => {
      if (document.hidden || document.activeElement !== frame) return;
      frame.blur();
      if (origin?.isConnected) origin.focus({ preventScroll: true });
      if (window.scrollX !== x || window.scrollY !== y) window.scrollTo(x, y);
    });
  };
  document.addEventListener("focusout", record);
  window.addEventListener("blur", onBlur);
  const inputEvents = ["wheel", "pointerdown", "touchmove", "keydown"] as const;
  for (const key of inputEvents) window.addEventListener(key, cancel, { passive: true });
  return () => {
    cancel();
    window.removeEventListener("blur", onBlur);
    document.removeEventListener("focusout", record);
    for (const key of inputEvents) window.removeEventListener(key, cancel);
  };
}
