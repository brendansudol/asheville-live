import { RoadConnection } from "./road-connection";
import { WebPicture, type Change, type WebStatus } from "./web-picture";
import { INIT, readChunk, roadLimit, type Notice, type RequestView } from "./road-wire";

// A wall and its dialog share the same live source. Only the latest random
// access fragment is kept for a new video element joining an existing tile.
type Feed = {
  views: Map<WebPicture, boolean>;
  init?: ArrayBuffer;
  last?: ArrayBuffer;
  status: WebStatus;
  eta?: number;
  timer?: number;
  joining?: boolean;
};
const feeds = new Map<number, Feed>();

let batch: number | undefined;
const connection = new RoadConnection(receive, showingRoad, (delay) => {
  for (const feed of feeds.values()) {
    if (delay) status(feed, "retrying", Date.now() + delay);
    else status(feed, "unavailable");
  }
});

const listeners = new Set<() => void>();
export function listenForVideo(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function countVideo() {
  let live = 0,
    blocked = 0;
  for (const [id, feed] of feeds) {
    if (showingRoad(id)) live++;
    if ([...feed.views.keys()].some((v) => v.needsGesture)) blocked++;
  }
  return [feeds.size, live, blocked].join(",");
}

export function playBlocked() {
  for (const feed of feeds.values()) for (const v of feed.views.keys()) if (v.needsGesture) v.resume();
}

function notify() {
  for (const listener of listeners) listener();
}

function sameBytes(a: ArrayBuffer, b: ArrayBuffer) {
  if (a.byteLength !== b.byteLength) return false;
  const bytes = new Uint8Array(b);
  return new Uint8Array(a).every((n, i) => n === bytes[i]);
}

function status(feed: Feed, value: WebStatus, eta?: number) {
  window.clearTimeout(feed.timer);
  feed.status = value;
  feed.joining = false;
  feed.eta = eta;
  feed.init = feed.last = undefined;
  for (const picture of feed.views.keys()) {
    picture.clear();
    picture.change(value, eta);
  }
}

function receive(data: unknown, transferred = false) {
  if (typeof data === "string") {
    let event: Notice;
    try {
      event = JSON.parse(data);
    } catch {
      return;
    }
    const feed = feeds.get(event?.id);
    if (!feed) return;
    const eta = "delay" in event && event.delay ? Date.now() + event.delay : undefined;
    if (event.type === "busy") {
      status(feed, "busy");
      feed.timer = window.setTimeout(schedule, 16000);
    } else if (event.type === "starting") status(feed, "connecting");
    else if (["queued", "retrying", "unavailable"].includes(event.type)) status(feed, event.type, eta);
    return;
  }
  if (!(data instanceof ArrayBuffer)) return;
  const chunk = readChunk(data);
  if (!chunk) return;
  const feed = feeds.get(chunk.id);
  if (!feed) return;
  if (chunk.type === INIT) {
    window.clearTimeout(feed.timer);
    // A different server can send a fresh MP4 initialization segment even
    // for the same camera and AVC codec. Keep the existing buffered picture
    // while the new encoder's keyframe is appended in sequence mode.
    if (feed.init && feed.last && [...feed.views.keys()].every((v) => v.live)) {
      if (sameBytes(feed.init, chunk.data)) {
        feed.joining = true;
        return;
      }
      if (transferred) {
        feed.joining = false;
        feed.init = chunk.data;
        feed.last = undefined;
        for (const v of feed.views.keys()) v.append(chunk.data);
        return;
      }
    }
    feed.joining = false;
    feed.init = chunk.data;
    feed.last = undefined;
    feed.status = "connecting";
    for (const v of feed.views.keys()) v.start(chunk.data);
  } else if (feed.init) {
    if (feed.joining) {
      feed.joining = false;
      if (feed.last && sameBytes(feed.last, chunk.data)) return;
    }
    feed.last = chunk.data;
    for (const v of feed.views.keys()) v.append(chunk.data);
  }
}

function selection(skip?: number): RequestView {
  const focus =
    [...feeds].find(([id, f]) => id !== skip && [...f.views.values()].includes(true))?.[0] ?? null;
  const ids = [...feeds.keys()].filter((id) => id !== skip && id !== focus);
  if (focus !== null) ids.unshift(focus);
  return { type: "watch", ids: ids.slice(0, roadLimit), focus };
}

function sync() {
  const pick = document.hidden ? { type: "watch" as const, ids: [], focus: null } : selection();
  if (!document.hidden) for (const [id, feed] of feeds) if (!pick.ids.includes(id)) status(feed, "busy");
  connection.watch(pick);
}
function schedule() {
  window.clearTimeout(batch);
  batch = window.setTimeout(sync, feeds.size ? 245 : 0);
}

export function retryRoad(id: number) {
  const feed = feeds.get(id);
  if (!feed) return;
  window.clearTimeout(feed.timer);
  for (const view of feed.views.keys()) view.resetRetries();
  status(feed, "connecting");
  if (!document.hidden) connection.watch(selection(id));
  schedule();
}

function recover(id: number, view: WebPicture) {
  const feed = feeds.get(id);
  if (!feed?.views.has(view)) return;
  if (!feed.init || !feed.last) return retryRoad(id);
  view.start(feed.init);
  view.append(feed.last);
}

export function showingRoad(id: number) {
  const feed = feeds.get(id);
  return !!feed && [...feed.views.keys()].some((v) => v.live);
}

export function watchRoad(id: number, video: HTMLVideoElement, detail: boolean, change: Change) {
  let feed = feeds.get(id);
  if (!feed) {
    feed = { views: new Map(), status: "queued" };
    feeds.set(id, feed);
  }
  const view = new WebPicture(
    video,
    (state, eta) => {
      change(state, eta);
      notify();
    },
    () => recover(id, view),
  );
  feed.views.set(view, detail);
  if (feed.init) {
    view.start(feed.init);
    if (feed.last) view.append(feed.last);
  } else view.change(feed.status, feed.eta);
  schedule();
  return {
    resume: () => view.resume(),
    release() {
      view.dispose();
      feed.views.delete(view);
      if (!feed.views.size) {
        window.clearTimeout(feed.timer);
        feeds.delete(id);
      }
      notify();
      schedule();
    },
  };
}
