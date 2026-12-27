import type { LiveStatus } from "./local-video";
import { videoMime } from "./road-wire";

export type WebStatus = LiveStatus | "busy" | "blocked";
export type Change = (status: WebStatus, eta?: number) => void;

// On iPhone the supported streaming API may be ManagedMediaSource only.
// MediaSource on older Safari versions is present but lacks AVC support.
export function sourceClass() {
  if (typeof window === "undefined" || typeof window.WebSocket === "undefined") return;
  const managed = (window as Window & { ManagedMediaSource?: typeof MediaSource }).ManagedMediaSource;
  return [window.MediaSource, managed].find((C) => C?.isTypeSupported?.(videoMime));
}

export class WebPicture {
  private src?: MediaSource;
  private url?: string;
  private buffer?: SourceBuffer;
  private queue: ArrayBuffer[] = [];
  private lastFrame = 0;
  private lastTime = -1;
  private lastCount = -1;
  private advancing = false;
  private blocked = false;
  private disposed = false;
  private watch?: number;
  private trying = false;
  private recovery?: number;
  private failures = 0;

  get needsGesture() {
    return this.blocked;
  }

  get live() {
    return this.advancing;
  }

  resetRetries() {
    this.failures = 0;
  }

  constructor(
    readonly video: HTMLVideoElement,
    readonly change: Change,
    private recover: () => void,
  ) {
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.disableRemotePlayback = true;
    this.video.addEventListener("canplay", this.tryPlay);
    this.video.addEventListener("error", this.failed);
  }

  start(bytes: ArrayBuffer) {
    this.clear();
    const Source = sourceClass();
    if (!Source || this.disposed) return this.change("unavailable");
    this.change("connecting");
    this.queue.push(bytes);
    const src = (this.src = new Source());
    this.url = URL.createObjectURL(src);
    this.lastFrame = performance.now();
    src.addEventListener(
      "sourceopen",
      () => {
        if (this.src !== src || this.buffer || this.disposed) return;
        try {
          this.buffer = src.addSourceBuffer(videoMime);
          // Every fragment starts at a random access point. Sequence mode
          // also lets late viewers join a camera that's been running for hours.
          this.buffer.mode = "sequence";
          this.buffer.addEventListener("updateend", this.flush);
          this.buffer.addEventListener("error", this.failed);
          this.flush();
        } catch {
          this.failed();
        }
      },
      { once: true },
    );
    this.video.src = this.url;
    this.watch = window.setInterval(this.check, 420);
  }
  append(bytes: ArrayBuffer) {
    if (!this.src || this.disposed) return;
    if (this.queue.length > 8) return this.failed();
    this.queue.push(bytes);
    this.flush();
  }

  private flush = () => {
    const buf = this.buffer;
    if (!buf || this.src?.readyState !== "open" || buf.updating || this.disposed) return;
    try {
      const times = buf.buffered;
      if (times.length) {
        const end = times.end(times.length - 1);
        const start = times.start(times.length - 1);
        const v = this.video;
        const lag = end - v.currentTime;
        if (v.currentTime + 0.05 < start || lag > 3.5) v.currentTime = Math.max(start, end - 1.1);
        if (times.start(0) < v.currentTime - 9) {
          buf.remove(0, v.currentTime - 4);
          return;
        }
        if (v.paused && !this.blocked) this.tryPlay();
      }
      const chunk = this.queue.shift();
      if (chunk) buf.appendBuffer(chunk);
    } catch {
      this.failed();
    }
  };

  private tryPlay = () => {
    if (!this.src || this.disposed || this.blocked || this.trying || !this.video.paused) return;
    const src = this.src;
    this.trying = true;
    void this.video
      .play()
      .catch((e: unknown) => {
        if (this.src !== src || this.disposed) return;
        if (e instanceof DOMException && e.name === "NotAllowedError") {
          this.blocked = true;
          this.change("blocked");
        } else if (!(e instanceof DOMException && e.name === "AbortError")) this.failed();
      })
      .finally(() => {
        if (this.src === src) this.trying = false;
      });
  };
  resume() {
    this.blocked = false;
    this.lastFrame = performance.now();
    this.change("connecting");
    this.tryPlay();
  }
  private check = () => {
    if (this.disposed || this.blocked || !this.src || document.hidden) return;
    const video = this.video,
      now = performance.now();
    const time = video.currentTime;
    const frames = video.getVideoPlaybackQuality?.().totalVideoFrames ?? 0;
    if (
      !video.paused &&
      video.readyState >= 2 &&
      video.videoWidth &&
      time > this.lastTime &&
      (frames > this.lastCount || !frames)
    ) {
      this.lastFrame = now;
      if (!this.advancing && this.lastTime >= 0 && time > 0) {
        this.advancing = true;
        this.resetRetries();
        this.change("live");
      }
      this.lastTime = time;
      this.lastCount = frames;
    } else if (now - this.lastFrame > 12500) {
      this.failed();
    } else if (now - this.lastFrame > 3600 && this.advancing) {
      this.advancing = false;
      this.change("connecting");
    }
  };
  private failed = () => {
    if (!this.src || this.disposed) return;
    this.clear();
    // Receiving bytes is not proof the device can decode them. Limit local
    // retries independently for the grid and an open detail view.
    const failures = ++this.failures;
    if (failures > 3) return this.change("unavailable");
    this.change("retrying");
    this.recovery = window.setTimeout(() => this.recover(), 800 * failures);
  };
  clear() {
    clearInterval(this.watch);
    window.clearTimeout(this.recovery);
    this.buffer?.removeEventListener("updateend", this.flush);
    this.buffer?.removeEventListener("error", this.failed);
    this.buffer = undefined;
    this.src = undefined;
    this.queue = [];
    this.lastTime = this.lastCount = -1;
    this.advancing = this.trying = this.blocked = false;
    if (this.url) {
      this.video.pause();
      this.video.removeAttribute("src");
      this.video.load();
      URL.revokeObjectURL(this.url);
      this.url = undefined;
    }
  }
  dispose() {
    this.disposed = true;
    this.video.removeEventListener("canplay", this.tryPlay);
    this.video.removeEventListener("error", this.failed);
    this.clear();
  }
}
