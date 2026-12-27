import { headerLength, INIT, roadPath, type RequestView } from "./road-wire";

const none: RequestView = { type: "watch", ids: [], focus: null };

function openSocket() {
  const url = new URL(roadPath, location.origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return new WebSocket(url);
}

function send(socket: WebSocket, request: RequestView) {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(request));
}

function stop(socket?: WebSocket) {
  if (!socket) return;
  send(socket, none);
  socket.close(1000);
}

// A replacement can land on a cold instance. Keep the working socket for
// just the cameras still waiting for their new encoder. The first INIT is
// always followed by a keyframe fragment. No video buffer lives here.
type Previous = { socket: WebSocket; waiting: Map<number, string | undefined> };

export class RoadConnection {
  private active?: WebSocket;
  private opening?: WebSocket;
  private previous?: Previous;
  private current = none;
  private reconnect?: ReturnType<typeof setTimeout>;
  private failures = 0;
  constructor(
    private receive: (data: unknown, transferred?: boolean) => void,
    private live: (id: number) => boolean,
    private offline: (delay?: number) => void,
    private create = openSocket,
  ) {}

  watch(request: RequestView) {
    this.current = request;
    if (!request.ids.length) {
      clearTimeout(this.reconnect);
      this.reconnect = undefined;
      this.failures = 0;
      const { active, opening, previous } = this;
      this.active = this.opening = this.previous = undefined;
      stop(opening);
      stop(previous?.socket);
      stop(active);
      return;
    }
    this.trim();
    if (this.active) send(this.active, request);
    else if (!this.reconnect && !this.opening) this.connect();
  }

  private trim() {
    const old = this.previous;
    if (!old) return;
    const { ids, focus } = this.current;
    for (const id of old.waiting.keys()) if (!ids.includes(id)) old.waiting.delete(id);
    if (!old.waiting.size) {
      this.previous = undefined;
      stop(old.socket);
      return;
    }
    send(old.socket, {
      type: "watch",
      ids: [...old.waiting.keys()],
      focus: focus && old.waiting.has(focus) ? focus : null,
    });
  }

  private message(socket: WebSocket, data: unknown) {
    if (socket !== this.active && socket !== this.previous?.socket) return;
    const old = this.previous;
    let id: number;
    const binary = data instanceof ArrayBuffer;
    if (binary) {
      if (data.byteLength < headerLength + 8 || data.byteLength > 1_600_000) return;
      id = new DataView(data).getUint16(0);
    } else if (typeof data === "string") {
      try {
        const item = JSON.parse(data);
        if (item.type === "renew") {
          if (socket === this.active && !old && !this.opening && this.current.ids.length) this.connect();
          return;
        }
        id = item.id;
      } catch {
        return;
      }
    } else return;
    if (!this.current.ids.includes(id)) return;
    let transferred = false;
    if (old?.socket === socket) {
      if (!old.waiting.has(id)) return;
      if (!binary) {
        const latest = old.waiting.get(id);
        old.waiting.delete(id);
        this.trim();
        this.receive(latest ?? data);
        return;
      }
    } else if (old?.waiting.has(id)) {
      if (!binary) {
        // Don't replace live video with a cold worker's queue messages.
        old.waiting.set(id, data as string);
        return;
      }
      if (new DataView(data).getUint8(2) !== INIT) return;
      transferred = true;
      old.waiting.delete(id);
      this.trim();
    }
    if (binary) this.failures = 0;
    this.receive(data, transferred);
  }

  private connect() {
    let incoming: WebSocket;
    try {
      incoming = this.opening = this.create();
    } catch {
      if (!this.active) this.offline();
      return;
    }
    incoming.binaryType = "arraybuffer";
    const deadline = setTimeout(() => {
      if (incoming.readyState === incoming.CONNECTING) incoming.close();
    }, 15000);
    incoming.onopen = () => {
      clearTimeout(deadline);
      if (this.opening !== incoming) return;
      const before = this.active;
      this.active = incoming;
      this.opening = undefined;
      if (before) {
        const waiting = new Map<number, string | undefined>();
        for (const id of this.current.ids) if (this.live(id)) waiting.set(id, undefined);
        this.previous = { socket: before, waiting };
        this.trim();
      }
      send(incoming, this.current);
    };
    incoming.onmessage = (e) => this.message(incoming, e.data);
    incoming.onclose = (e) => {
      clearTimeout(deadline);
      if (this.previous?.socket === incoming) {
        const { waiting } = this.previous;
        this.previous = undefined;
        for (const [id, notice] of waiting)
          this.receive(notice ?? JSON.stringify({ type: "starting", id }));
        return;
      }
      if (this.opening === incoming) this.opening = undefined;
      else if (this.active === incoming) this.active = undefined;
      else return;
      if (this.active || this.opening || !this.current.ids.length) return;
      if (this.previous?.socket.readyState === incoming.OPEN) {
        this.active = this.previous.socket;
        this.previous = undefined;
        send(this.active, this.current);
        return;
      }
      if (e.code === 1008) return this.offline();
      const delay = e.code === 1012 ? 180 : Math.min(30000, 800 * 2 ** Math.min(this.failures++, 6));
      this.reconnect = setTimeout(() => {
        this.reconnect = undefined;
        this.watch(this.current);
      }, delay);
      if (e.code !== 1012) this.offline(delay);
    };
  }
}
