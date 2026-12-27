import { WebSocket } from "ws";
import { INIT, MEDIA, roadLimit, type Notice, type RequestView } from "../../src/lib/road-wire";
import { full, tile, type Segment } from "./media";
import { PublicPlayers, WrongCamera } from "./players";
import { packet, parseWatch } from "./protocol";

// Leave a margin for instance retirement. A shorter socket limit keeps
// local deployments compatible with a default 300-second function.
export function connectionLifetime(seconds = process.env.AVL_FUNCTION_SECONDS) {
  const duration = Number(seconds);
  return Number.isInteger(duration) && duration >= 120 && duration <= 800
    ? (duration - 15) * 1000
    : 255000;
}
const pace = [20000, 120000, 300000, 900000];

type Viewer = {
  socket: WebSocket;
  ids: Set<number>;
  focus: number | null;
  initialized: Map<number, Buffer>;
};
type Slot = {
  id: number;
  viewers: Set<Viewer>;
  state: Notice;
  last?: Segment;
  controller?: AbortController;
  failures: number;
  since?: number;
  retryAt?: number;
  retry?: NodeJS.Timeout;
  dispose?: NodeJS.Timeout;
};

function send(viewer: Viewer, state: Notice) {
  if (viewer.socket.readyState === WebSocket.OPEN) viewer.socket.send(JSON.stringify(state));
}

// A viewer joining mid-stream can begin at the latest keyframe. Drop stale
// fragments instead of accumulating video if a phone is on a slow connection.
function deliver(viewer: Viewer, id: number, chunk: Segment) {
  const { socket, initialized } = viewer;
  if (socket.readyState !== WebSocket.OPEN) return;
  if (socket.bufferedAmount > 1_500_000) {
    initialized.delete(id);
    return;
  }
  if (initialized.get(id) !== chunk.init) {
    socket.send(packet(id, INIT, chunk.init));
    initialized.set(id, chunk.init);
  }
  socket.send(packet(id, MEDIA, chunk.media));
}

export class Room {
  private slots = new Map<number, Slot>();
  private clients = new Set<Viewer>();
  private closed = false;
  constructor(
    private players: Pick<PublicPlayers, "run" | "close" | "reprioritize"> = new PublicPlayers(),
    private capacity: number = roadLimit,
    private lifetime = connectionLifetime(),
  ) {}

  stats() {
    return {
      viewers: this.clients.size,
      cameras: this.slots.size,
      playing: [...this.slots.values()].filter((s) => s.last).length,
    };
  }

  private start(slot: Slot) {
    clearTimeout(slot.retry);
    slot.retryAt = undefined;
    if (this.closed || !slot.viewers.size || slot.controller) return;
    const { id, viewers } = slot;
    const controller = (slot.controller = new AbortController());
    const signal = controller.signal;
    const focused = () => [...viewers].some((v) => v.focus === id);
    const state = (message: Notice) => {
      if (signal.aborted) return;
      slot.state = message;
      for (const v of viewers) send(v, message);
    };
    state({ type: "queued", id });
    void this.players
      .run({
        id,
        signal,
        focused,
        picture: () => (focused() ? full : tile),
        status: (status, delay) =>
          state(status === "queued" ? { type: "queued", id, delay } : { type: "starting", id }),
        segment: (media) => {
          if (signal.aborted) return;
          slot.since ??= Date.now();
          if (Date.now() - slot.since >= 60000) slot.failures = 0;
          slot.last = media;
          for (const viewer of viewers) deliver(viewer, id, media);
        },
      })
      .catch((error: unknown) => {
        if (signal.aborted) return;
        slot.controller = undefined;
        slot.last = undefined;
        slot.since = undefined;
        for (const viewer of viewers) viewer.initialized.delete(id);
        if (error instanceof WrongCamera) {
          state({ id, type: "unavailable" });
          return;
        }
        const delay = pace[Math.min(slot.failures++, pace.length - 1)];
        slot.retryAt = Date.now() + delay;
        state({ id, type: "retrying", delay });
        if (process.env.ASHEVILLE_DEBUG === "1")
          console.warn("DriveNC retry", id, error instanceof Error ? error.name : "error", delay);
        slot.retry = setTimeout(() => this.start(slot), delay);
      });
  }

  private remove(slot: Slot) {
    if (this.slots.get(slot.id) !== slot) return;
    this.slots.delete(slot.id);
    clearTimeout(slot.retry);
    clearTimeout(slot.dispose);
    slot.controller?.abort();
    slot.last = undefined;
    slot.viewers.clear();
  }
  private release(viewer: Viewer, id: number, grace: boolean) {
    viewer.ids.delete(id);
    viewer.initialized.delete(id);
    const slot = this.slots.get(id);
    if (!slot || !slot.viewers.delete(viewer) || slot.viewers.size) return;
    // Give a reconnecting socket a brief handoff. Explicit changes and
    // Pause release immediately. Reclaim this capacity first under load.
    if (grace) {
      slot.dispose = setTimeout(() => {
        if (!slot.viewers.size) this.remove(slot);
      }, 4500);
    } else this.remove(slot);
  }

  private join(viewer: Viewer, id: number) {
    let slot = this.slots.get(id);
    if (!slot && this.slots.size >= this.capacity) {
      for (const old of this.slots.values()) {
        if (!old.viewers.size) {
          this.remove(old);
          break;
        }
      }
    }
    if (!slot && this.slots.size >= this.capacity) {
      send(viewer, { type: "busy", id });
      return;
    }
    if (!slot) {
      slot = { id, viewers: new Set(), state: { type: "queued", id }, failures: 0 };
      this.slots.set(id, slot);
    }
    clearTimeout(slot.dispose);
    viewer.ids.add(id);
    slot.viewers.add(viewer);
    if (slot.last) deliver(viewer, id, slot.last);
    else if (slot.retryAt && slot.retryAt > Date.now())
      send(viewer, { type: "retrying", id, delay: slot.retryAt - Date.now() });
    else if (slot.state.type === "unavailable" || slot.controller) send(viewer, slot.state);
    else this.start(slot);
  }

  private sync(viewer: Viewer, request: RequestView) {
    for (const id of viewer.ids) if (!request.ids.includes(id)) this.release(viewer, id, false);
    viewer.focus = request.focus;
    for (const id of request.ids) if (!viewer.ids.has(id)) this.join(viewer, id);
    this.players.reprioritize();
  }

  attach(socket: WebSocket) {
    if (this.closed || this.clients.size >= 16) return socket.close(1013, "Wall full");
    const viewer: Viewer = { socket, ids: new Set(), initialized: new Map(), focus: null };
    this.clients.add(viewer);
    let reset = Date.now();
    let count = 0;
    let answered = true;
    const heartbeat = setInterval(() => {
      if (!answered) return socket.terminate();
      answered = false;
      socket.ping();
    }, 20000);
    socket.on("pong", () => {
      answered = true;
    });
    // Vercel can retire long-lived invocations. Rotate while there's still
    // time for the browser to resubscribe without losing its video buffers.
    const renew =
      this.lifetime >= 90000
        ? setTimeout(() => {
            if (viewer.ids.size && socket.readyState === WebSocket.OPEN)
              socket.send(JSON.stringify({ type: "renew" }));
          }, this.lifetime - 60000)
        : undefined;
    const rotate = setTimeout(() => socket.close(1012, "Rejoin"), this.lifetime);
    const hello = setTimeout(() => socket.close(1008, "No selection"), 10000);
    socket.once("close", () => {
      this.clients.delete(viewer);
      clearTimeout(renew);
      clearTimeout(rotate);
      clearTimeout(hello);
      clearInterval(heartbeat);
      for (const id of viewer.ids) this.release(viewer, id, true);
    });
    socket.once("error", () => socket.terminate());
    socket.on("message", (raw, binary) => {
      if (binary || this.closed) return socket.close(1008, "Invalid message");
      if (Date.now() - reset > 10000) {
        count = 0;
        reset = Date.now();
      }
      if (++count > 50) return socket.close(1008, "Too many changes");
      let request: RequestView | null = null;
      try {
        request = parseWatch(JSON.parse(raw.toString()));
      } catch {
        /* reject malformed requests */
      }
      if (!request) return socket.close(1008, "Invalid selection");
      clearTimeout(hello);
      this.sync(viewer, request);
      if (!request.ids.length) socket.close(1000, "Paused");
    });
  }
  async close() {
    this.closed = true;
    for (const viewer of this.clients) viewer.socket.close(1001, "Server stopping");
    for (const slot of this.slots.values()) this.remove(slot);
    await this.players.close();
  }
}
