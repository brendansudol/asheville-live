import { WebSocket } from "ws";
import { byId } from "../../src/data";
import { localCamera, type Camera } from "../../src/lib/model";
import { Playback, validOffer } from "./peer";
import { Sources, type Source } from "./sources";

interface Slot {
  controller: AbortController;
  state: "queued" | "connecting";
  viewers: Map<WebSocket, number>;
  live: Promise<Source>;
  release?: NodeJS.Timeout;
  eta?: number;
}
function width(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 16384 ? value : 0;
}
function send(socket: WebSocket, state: string, sdp?: string, eta?: number) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ state, sdp, eta }));
}

// Opening the same camera in another tab shares the publisher player. Signaling
// is scoped to the lifetime of one local socket. Video does not pass through Node.
export class Hub {
  private sources = new Sources();
  private slots = new Map<string, Slot>();

  private subscribe(c: Camera, ws: WebSocket, size: number) {
    const old = this.slots.get(c.id);
    if (old) {
      clearTimeout(old.release);
      old.viewers.set(ws, size);
      return old;
    }
    const controller = new AbortController();
    const { signal } = controller;
    const viewers = new Map([[ws, size]]);
    const live = Promise.resolve()
      .then(() =>
        this.sources.open(
          c,
          signal,
          () => [...viewers.values()].some((w) => w >= 720),
          () => {
            const slot = this.slots.get(c.id);
            if (!slot || slot.controller !== controller) return;
            slot.state = "connecting";
            for (const peer of viewers.keys()) send(peer, "connecting");
          },
          (eta) => {
            const slot = this.slots.get(c.id);
            if (!slot || slot.controller !== controller || slot.eta === eta) return;
            slot.eta = eta;
            for (const peer of viewers.keys()) send(peer, "queued", undefined, eta);
          },
        ),
      )
      .then(async (source) => {
        const { page, selector } = source;
        const lost = () => {
          if (!signal.aborted) for (const peer of viewers.keys()) peer.close(1011, "Player closed");
        };
        page.on("close", lost);
        page.on("crash", lost);
        signal.addEventListener(
          "abort",
          () => {
            page.off("close", lost);
            page.off("crash", lost);
          },
          { once: true },
        );
        signal.throwIfAborted();
        const ready = await page.waitForFunction(
          (selector) => {
            const v = document.querySelector(selector) as HTMLVideoElement | null;
            return !!v && !v.paused && v.readyState >= 2 && v.videoWidth > 0 && v.currentTime > 0;
          },
          selector,
          { timeout: 26000, polling: 250 },
        );
        await ready.dispose();
        signal.throwIfAborted();
        return source;
      });
    const slot: Slot = { controller, viewers, state: "queued", live };
    this.slots.set(c.id, slot);
    return slot;
  }

  private release(c: Camera, ws: WebSocket) {
    const slot = this.slots.get(c.id);
    if (!slot || !slot.viewers.delete(ws) || slot.viewers.size) return;
    // Allow a short handoff across a refresh. Cancel queued starts immediately.
    const dispose = () => {
      if (slot.viewers.size || slot !== this.slots.get(c.id)) return;
      this.slots.delete(c.id);
      slot.controller.abort();
    };
    if (slot.state === "queued") dispose();
    else slot.release = setTimeout(dispose, 900);
  }

  attach(ws: WebSocket) {
    let camera: Camera | undefined;
    let playback: Playback | undefined;
    const timeout = setTimeout(() => ws.close(1008), 6000);
    const cleanup = () => {
      clearTimeout(timeout);
      playback?.stop();
      if (camera) this.release(camera, ws);
      camera = undefined;
    };
    ws.once("close", cleanup);
    ws.once("error", () => {
      cleanup();
      ws.terminate();
    });
    ws.on("message", async (data, binary) => {
      if (binary) return ws.close(1008);
      try {
        const message = JSON.parse(data.toString());
        const size = width(message?.width);
        if (camera && message?.type === "resize" && playback && size) {
          this.slots.get(camera.id)?.viewers.set(ws, size);
          playback.resize(size);
          this.sources.reprioritize();
          return;
        }
        const c = byId.get(message?.id);
        if (
          camera ||
          !c ||
          !localCamera(c) ||
          !size ||
          message?.type !== "view" ||
          !validOffer(message.sdp)
        )
          return ws.close(1008, "Invalid view");
        if ((this.slots.get(c.id)?.viewers.size ?? 0) >= 3) return ws.close(1013, "Too many viewers");
        clearTimeout(timeout);
        camera = c;
        playback = new Playback(size);
        const slot = this.subscribe(c, ws, size);
        send(ws, slot.state, undefined, slot.eta);
        const source = await slot.live;
        if (ws.readyState !== WebSocket.OPEN) return;
        const sdp = await playback.connect(source, message.sdp);
        send(ws, "answer", sdp);
        if (process.env.ASHEVILLE_DEBUG === "1") console.log("Playing", c.id);
      } catch (error) {
        if (ws.readyState === WebSocket.OPEN) {
          if (process.env.ASHEVILLE_DEBUG === "1")
            console.warn(camera?.id, String(error).split("\n")[0].slice(0, 145));
          send(ws, "unavailable");
          ws.close(1011);
        }
      }
    });
  }
  async close() {
    for (const { controller, release, viewers } of this.slots.values()) {
      clearTimeout(release);
      controller.abort();
      for (const ws of viewers.keys()) ws.terminate();
    }
    this.slots.clear();
    await this.sources.close();
  }
}
