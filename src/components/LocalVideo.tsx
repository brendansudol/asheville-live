import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Clock3, LoaderCircle, RefreshCw, Play } from "lucide-react";
import { sourceClass, type WebStatus } from "@/lib/web-picture";
import { watchRoad, retryRoad } from "@/lib/web-wall";
import { useOnline } from "./hooks";
import type { Camera, PlaybackMode } from "@/lib/model";
import { restartVideo, stalledVideo, subscribeVideo, type LiveStatus } from "@/lib/local-video";
import { restartWidget, watchWidget, keepWallPosition } from "@/lib/tab-video";

// Capability is stable for this browser. Hydrate without reading window
// during the server render or briefly advertising an unsupported player.
const noChanges = () => () => {};
const canPlayWeb = () => process.env.NEXT_PUBLIC_ROAD_WALL === "1" && !!sourceClass();
const onServer = () => false;

export function usePlaybackMode() {
  const web = useSyncExternalStore(noChanges, canPlayWeb, onServer);
  const [mode, setMode] = useState<PlaybackMode>("manual");
  useEffect(() => {
    // The family build has a same-origin media endpoint. A regular browser
    // needs no local service, cross-site controls, credentials or extension.
    const mayUseHelper =
      process.env.NEXT_PUBLIC_HOSTED !== "1" && ["localhost", "127.0.0.1"].includes(location.hostname);
    const abort = new AbortController();
    const check = () => {
      if (document.body.dataset.viewer === "window" && "moveBefore" in Element.prototype) {
        abort.abort();
        setMode("tab");
        return true;
      }
      return false;
    };
    window.addEventListener("asheville-live:window", check);
    if (!check() && mayUseHelper && typeof RTCPeerConnection !== "undefined") {
      void fetch("/api/traffic", { signal: abort.signal, cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((info) => {
          if (info?.enabled === true && !abort.signal.aborted) setMode("helper");
        })
        .catch(() => {});
    }
    return () => {
      abort.abort();
      window.removeEventListener("asheville-live:window", check);
    };
  }, []);
  useEffect(() => (mode === "tab" ? keepWallPosition() : undefined), [mode]);
  return mode === "manual" && web ? "web" : mode;
}

const labels = {
  queued: "Queued",
  connecting: "Starting",
  live: "Live",
  retrying: "Retrying",
  unavailable: "Video offline",
  disconnected: "No connection",
  blocked: "Tap to play",
  busy: "Preview",
} as const;

function Waiting({ eta, retry = false }: { eta: number; retry?: boolean }) {
  const [text, show] = useState("Queued");
  useEffect(() => {
    const update = () => {
      const seconds = Math.round((eta - Date.now()) / 1000);
      show(
        seconds >= 60
          ? "~" + Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0")
          : seconds > 0
            ? "~" + seconds + "s"
            : "Queued",
      );
    };
    const timer = setInterval(update, 1000);
    const frame = requestAnimationFrame(update);
    return () => {
      clearInterval(timer);
      cancelAnimationFrame(frame);
    };
  }, [eta]);
  return <>{retry && text !== "Queued" ? "Retry " + text : text}</>;
}

type PlayerProps = { c: Camera; detail?: boolean };
export function reloadPlayer(id: string, engine: PlaybackMode) {
  if (engine === "web") retryRoad(Number(id.slice(3)));
  else if (engine === "tab") restartWidget(id);
  else if (engine === "helper") restartVideo(id);
}
export function LocalVideo({ engine, ...props }: PlayerProps & { engine: PlaybackMode }) {
  if (engine === "manual") return null;
  if (engine === "web") return <WebPlayer {...props} />;
  return engine === "tab" ? <TabPlayer {...props} /> : <HelperPlayer {...props} />;
}

function WebPlayer({ c, detail = false }: PlayerProps) {
  const online = useOnline();
  const video = useRef<HTMLVideoElement>(null);
  const session = useRef<ReturnType<typeof watchRoad> | null>(null);
  const [state, update] = useState<{ status: WebStatus; eta?: number }>({ status: "queued" });
  const id = c.feed.kind === "snapshot" ? c.feed.driveNC?.id : undefined;
  useEffect(() => {
    if (!id || !video.current || !online) return;
    const current = watchRoad(id, video.current, detail, (status, eta) => update({ status, eta }));
    session.current = current;
    return () => {
      session.current = null;
      current.release();
    };
  }, [id, detail, online]);
  if (!id) return null;
  const status = online ? state.status : "disconnected";
  return (
    <div className={"local-video web-video" + (detail ? " detailed" : "")} data-state={status}>
      <video
        ref={video}
        muted
        autoPlay
        playsInline
        disableRemotePlayback
        aria-label={c.name + " · DriveNC video"}
      />
      {status === "blocked" ? (
        <button className="action reconnect" onClick={() => session.current?.resume()}>
          <Play size={15} /> Tap to play
        </button>
      ) : (
        <PlaybackBadge
          status={status}
          eta={state.eta}
          retry={detail ? () => retryRoad(id) : undefined}
        />
      )}
    </div>
  );
}

function TabPlayer({ c, detail = false }: PlayerProps) {
  const online = useOnline();
  const slot = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<LiveStatus>("queued");
  const [eta, setEta] = useState<number>();
  useLayoutEffect(() => {
    if (!slot.current || !online) return;
    return watchWidget(c, {
      slot: slot.current,
      detail,
      update: (value, eta) => {
        setStatus(value);
        setEta(eta);
      },
    });
  }, [c, detail, online]);
  const state = online ? status : "disconnected";
  return (
    <div className={"local-video widget-video" + (detail ? " detailed" : "")} data-state={state}>
      <div className="widget-slot" ref={slot} inert />
      <PlaybackBadge status={state} eta={eta} retry={detail ? () => restartWidget(c.id) : undefined} />
    </div>
  );
}

function HelperPlayer({ c, detail = false }: PlayerProps) {
  const video = useRef<HTMLVideoElement>(null);
  const [eta, setEta] = useState<number>();
  const [status, update] = useState<LiveStatus>("queued");
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    let decoded = 0;
    let lastFrame = 0;
    let watching = false;
    let released = false;
    const size = () => (detail ? 1280 : Math.max(1, Math.round(v.clientWidth)));
    const subscription = subscribeVideo(
      c.id,
      ({ status, stream, eta }) => {
        setEta(eta);
        watching = !!stream;
        if (stream) {
          if (v.srcObject === stream) return;
          update("connecting");
          lastFrame = Date.now();
          v.srcObject = stream;
          void v.play().catch(() => {
            if (!released && v.srcObject === stream) update("unavailable");
          });
        } else {
          v.srcObject = null;
          update(status);
        }
      },
      size(),
    );
    const observer = new ResizeObserver(() => subscription.size(size()));
    observer.observe(v);
    const watchdog = setInterval(() => {
      if (!watching || document.hidden) return;
      // WebKit may report zero decoded frames for a playing MediaStream.
      const frames = v.getVideoPlaybackQuality?.().totalVideoFrames || v.currentTime;
      if (frames !== decoded) {
        lastFrame = Date.now();
        decoded = frames;
        if (!v.paused && v.videoWidth > 0) update("live");
      } else if (Date.now() - lastFrame > 15000) stalledVideo(c.id);
    }, 2500);
    return () => {
      released = true;
      subscription.release();
      v.srcObject = null;
      observer.disconnect();
      clearInterval(watchdog);
    };
  }, [c.id, detail]);
  return (
    <div className={"local-video" + (detail ? " detailed" : "")} data-state={status}>
      <video
        ref={video}
        autoPlay
        playsInline
        muted
        aria-label={c.name + " live video"}
        onPlaying={(e) => {
          if (e.currentTarget.videoWidth) update("live");
        }}
      />
      <PlaybackBadge status={status} eta={eta} retry={detail ? () => restartVideo(c.id) : undefined} />
    </div>
  );
}

function PlaybackBadge({
  status,
  eta,
  retry,
}: {
  status: WebStatus | "disconnected";
  eta?: number;
  retry?: () => void;
}) {
  const title =
    status === "queued"
      ? "Video starts when a player is free"
      : status === "retrying"
        ? "Reconnecting automatically"
        : status === "busy"
          ? "Open this camera to play it next."
          : status === "live"
            ? "Live video · muted"
            : labels[status];
  return (
    <>
      <span className={"tag " + status} title={title}>
        {status === "live" ? (
          <span className="signal-dot" />
        ) : status === "queued" || (status === "retrying" && eta) ? (
          <Clock3 />
        ) : status === "unavailable" || status === "disconnected" || status === "busy" ? (
          <span className="small-dot" />
        ) : (
          <LoaderCircle className="turning" />
        )}
        {(status === "queued" || status === "retrying") && eta ? (
          <Waiting eta={eta} retry={status === "retrying"} />
        ) : (
          labels[status]
        )}
      </span>
      {retry && (status === "unavailable" || status === "retrying" || status === "busy") && (
        <button className="action reconnect" onClick={retry}>
          <RefreshCw size={14} />
          Retry video
        </button>
      )}
    </>
  );
}
export function PlayerCredit({ c }: { c: Camera }) {
  if (c.feed.kind !== "player" || !c.feed.partner) return null;
  return (
    <span className="player-credit">
      <a href={c.source} title={c.name + " · Source · " + c.provider} target="_blank" rel="noreferrer">
        {c.provider}
      </a>
      {c.feed.credit && (
        <>
          <span className="via">via</span>
          <a title={c.name + " on OpenCCTV"} href={c.feed.credit} target="_blank" rel="noreferrer">
            OpenCCTV
          </a>
        </>
      )}
    </span>
  );
}
