// A wall tile and the enlarged viewer can subscribe to the same decoded stream.
// WebRTC is receive-only. The signaling socket is always on the local app origin.
export type LiveStatus = "queued" | "connecting" | "live" | "retrying" | "unavailable";
type State = { status: LiveStatus; stream?: MediaStream; eta?: number };
type Listener = (view: State) => void;
const channels = new Map<string, Channel>();

class Channel {
  private listeners = new Map<Listener, number>();
  private state: State = { status: "queued" };
  private peer?: RTCPeerConnection;
  private socket?: WebSocket;
  private timeout?: number;
  private reap?: number;
  private retries = 0;
  private size = 0;
  private generation = 0;

  constructor(readonly id: string) {
    // Scrolling across a row shouldn't open a collection of short-lived sessions.
    this.timeout = window.setTimeout(() => this.connect(), 340);
  }
  subscribe(listener: Listener, width: number) {
    window.clearTimeout(this.reap);
    this.listeners.set(listener, width);
    this.resize();
    listener(this.state);
    return {
      size: (width: number) => {
        if (!this.listeners.has(listener)) return;
        this.listeners.set(listener, width);
        this.resize();
      },
      release: () => {
        this.listeners.delete(listener);
        if (this.listeners.size) {
          this.resize();
          return;
        }
        // Hold for the React handoff between a tile and its detail view.
        const dispose = () => {
          channels.delete(this.id);
          this.end();
        };
        if (document.hidden) dispose();
        else this.reap = window.setTimeout(dispose, 130);
      },
    };
  }
  private publish(state: State) {
    this.state = state;
    for (const listener of this.listeners.keys()) listener(state);
  }
  private resize() {
    const w = Math.max(...this.listeners.values());
    const next = w >= 720 ? 1280 : w >= 360 ? 600 : w >= 220 ? 330 : 200;
    if (this.size === next) return;
    this.size = next;
    if (this.socket?.readyState === WebSocket.OPEN)
      this.socket.send(JSON.stringify({ type: "resize", width: this.size }));
  }
  private end() {
    clearTimeout(this.timeout);
    this.generation++;
    this.peer?.close();
    this.socket?.close();
    this.peer = undefined;
    this.socket = undefined;
    this.state.stream?.getTracks().forEach((track) => track.stop());
  }
  private fail() {
    this.end();
    if (!this.listeners.size) return;
    if (this.retries++ >= 2) {
      this.publish({ status: "unavailable" });
      return;
    }
    this.publish({ status: "retrying" });
    this.timeout = window.setTimeout(
      () => this.connect(),
      (this.retries === 1 ? 16000 : 50000) + Math.random() * 3000,
    );
  }
  restart() {
    this.end();
    this.retries = 0;
    void this.connect();
  }
  stalled() {
    if (this.state.status === "live") this.fail();
  }
  private async connect() {
    if (!this.listeners.size) return;
    const generation = ++this.generation;
    const current = () => generation === this.generation;
    const failed = () => {
      if (current()) this.fail();
    };
    this.publish({ status: "queued" });
    this.timeout = window.setTimeout(failed, 1000000);
    try {
      const pc = (this.peer = new RTCPeerConnection({ iceServers: [] }));
      pc.addTransceiver("video", { direction: "recvonly" });
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed") failed();
      };
      pc.ontrack = ({ track }) => {
        if (!current() || track.kind !== "video") return;
        track.onended = failed;
        const stream = new MediaStream([track]);
        track.onunmute = () => {
          if (!current()) return;
          clearTimeout(this.timeout);
          this.retries = 0;
          this.publish({ status: "live", stream });
        };
      };
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if (!current()) return;
      const socket = (this.socket = new WebSocket(
        new URL("/api/traffic/live", location.origin.replace(/^http/, "ws")),
      ));
      socket.onopen = () => {
        if (current())
          socket.send(JSON.stringify({ type: "view", id: this.id, width: this.size, sdp: offer.sdp }));
      };
      socket.onmessage = async (event) => {
        if (!current()) return;
        try {
          const message = JSON.parse(event.data);
          if (message.state === "queued") {
            this.publish({ status: "queued", eta: message.eta });
          } else if (message.state === "connecting") {
            this.publish({ status: "connecting" });
            clearTimeout(this.timeout);
            this.timeout = window.setTimeout(failed, 50000);
          } else if (message.state === "answer") {
            clearTimeout(this.timeout);
            this.timeout = window.setTimeout(failed, 16000);
            await pc.setRemoteDescription({ type: "answer", sdp: message.sdp });
          } else if (message.state === "unavailable") failed();
        } catch {
          failed();
        }
      };
      socket.onerror = failed;
      socket.onclose = failed;
    } catch {
      failed();
    }
  }
}

export function subscribeVideo(id: string, listener: Listener, width: number) {
  let channel = channels.get(id);
  if (!channel) {
    channel = new Channel(id);
    channels.set(id, channel);
  }
  return channel.subscribe(listener, width);
}
export function restartVideo(id: string) {
  channels.get(id)?.restart();
}
export function stalledVideo(id: string) {
  channels.get(id)?.stalled();
}
