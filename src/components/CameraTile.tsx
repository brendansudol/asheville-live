import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  CameraOff,
  Clock3,
  Expand,
  ExternalLink,
  MapPin,
  Play,
  RefreshCw,
  Star,
} from "lucide-react";
import type { Camera, FrameSize, PlaybackMode } from "@/lib/model";
import { frameUrl, hasRoadPlayer, automaticPlayer } from "@/lib/model";
import { timeFormat } from "@/lib/directory";
import { showingRoad } from "@/lib/web-wall";
import { roadLimit } from "@/lib/road-wire";
import { fitWall } from "@/lib/fit";
import { queueFrame } from "@/lib/queue";
import { useOnScreen } from "./hooks";
import { RoadMonitor, type RoadControls } from "./RoadMonitor";
import { PartnerStream } from "./PartnerStream";
import { MediaPlayer } from "./MediaPlayer";
import { LocalVideo, PlayerCredit } from "./LocalVideo";

type Preview = { url: string; modified: number | null; checked: number };
type State = "loading" | "available" | "offline" | "delayed" | "external";
const needsRetry = (state: State) => state === "offline" || state === "delayed";

interface FrameRequest {
  size?: FrameSize;
  attempt?: number;
  paused?: boolean;
}
export function useFrame(
  c: Camera,
  enabled: boolean,
  { size = "preview", attempt = 0, paused = false }: FrameRequest = {},
) {
  const [frame, setFrame] = useState<Preview>();
  const [status, setStatus] = useState<State>(
    c.feed.kind === "external" ? "external" : c.feed.frame ? "loading" : "available",
  );
  const hold = paused && status !== "loading";
  useEffect(() => {
    const feed = c.feed;
    if (hold || !enabled || feed.kind === "external" || !feed.frame) return;
    let running = true;
    let timer: number;
    const controller = new AbortController();
    const update = async () => {
      // Keep the last preview as a fallback while video is actually moving.
      if (size !== "full" && feed.kind === "snapshot" && feed.driveNC && showingRoad(feed.driveNC.id)) {
        timer = window.setTimeout(update, 12000);
        return;
      }
      let wait = feed.refresh * 1000;
      try {
        const load = async () => {
          const response = await fetch(frameUrl(c.id, size), {
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(14000)]),
          });
          if (!response.ok || !response.headers.get("content-type")?.startsWith("image/"))
            throw new Error();
          const data = await response.blob();
          const modified = Number(response.headers.get("X-Frame-Updated")) || null;
          const checked = Number(response.headers.get("X-Checked-At")) || Date.now();
          return { data, modified, checked };
        };
        const { data, modified, checked } = await (size === "full"
          ? load()
          : queueFrame(controller.signal, load));
        if (!running) return;
        const url = URL.createObjectURL(data);
        const image = new Image();
        image.src = url;
        try {
          await image.decode();
        } catch {
          URL.revokeObjectURL(url);
          throw new Error();
        }
        if (!running) {
          URL.revokeObjectURL(url);
          return;
        }
        setFrame({ url, modified, checked });
        const stale = Date.now() - (modified ?? checked) > Math.max(600000, wait * 3);
        setStatus(stale ? "delayed" : "available");
      } catch {
        if (!running) return;
        setStatus("offline");
        wait = Math.min(wait, 60000);
      }
      if (running) timer = window.setTimeout(update, wait);
    };
    void update();
    return () => {
      running = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [enabled, c, size, attempt, hold]);
  useEffect(
    () => () => {
      if (frame?.url) URL.revokeObjectURL(frame.url);
    },
    [frame],
  );
  return { frame, status: status === "offline" && frame ? "delayed" : status };
}

export function Favorite({
  c,
  starred,
  onStar,
}: {
  c: Camera;
  starred: boolean;
  onStar: (c: Camera) => void;
}) {
  const label = (starred ? "Remove from favorites: " : "Add to favorites: ") + c.name;
  return (
    <button
      className="icon-btn star"
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={starred}
      onClick={() => onStar(c)}
    >
      <Star size={18} fill={starred ? "currentColor" : "none"} aria-hidden="true" />
    </button>
  );
}

export function Frame({ c, frame, status }: { c: Camera; frame?: Preview; status: State }) {
  if (frame)
    return <img className="frame" src={frame.url} alt={c.name + " · " + c.provider} draggable="false" />;
  if (c.feed.kind === "player" && !c.feed.frame)
    return (
      <div className="poster link-preview">
        <Play size={24} />
        <span>Video by {c.provider}</span>
      </div>
    );
  if (status === "external")
    return (
      <div className="poster link-preview">
        <ExternalLink size={26} />
        <span>Watch on {c.provider}</span>
      </div>
    );
  return status === "loading" ? (
    <div className="poster skeleton" aria-label="Loading camera" />
  ) : (
    <div className="poster unavailable">
      <CameraOff size={24} />
      <span>Feed unavailable</span>
    </div>
  );
}
export function Badge({
  c,
  status,
  frame,
  paused = false,
  video = false,
}: {
  c: Camera;
  status: State;
  frame?: Preview;
  paused?: boolean;
  video?: boolean;
}) {
  if (paused)
    return (
      <span className="tag">
        <span className="small-dot" />
        Paused
      </span>
    );
  if (c.feed.kind === "external")
    return (
      <span className="tag">
        <ArrowUpRight />
        Source
      </span>
    );
  if (status === "offline")
    return (
      <span className="tag down">
        <span className="small-dot" />
        Offline
      </span>
    );
  if (c.sample)
    return (
      <span className="tag" title="Generated illustration">
        Demo
      </span>
    );
  if (c.feed.kind === "player" && c.feed.partner && !video)
    return (
      <span className="tag" title="Open to watch the video">
        <Play fill="currentColor" />
        Preview
      </span>
    );
  const stamp = frame ? timeFormat.format(frame.modified ?? frame.checked) : null;
  if (status === "delayed")
    return (
      <span className="tag delayed" title={"Last frame · " + stamp}>
        <Clock3 />
        Delayed
      </span>
    );
  if (c.feed.kind === "player")
    return (
      <span
        className={"tag " + (video ? "live" : "")}
        title={video ? "Live player · muted" : "Open to play live video"}
      >
        {video ? <span className="signal-dot" /> : <Play fill="currentColor" />}
        {video ? "Live" : "Video"}
      </span>
    );
  const interval = c.feed.refresh;
  return (
    <span
      className="tag"
      title={"Snapshot updated every " + interval + "s" + (stamp ? " · " + stamp : "")}
    >
      <RefreshCw />
      {interval >= 120 ? interval / 60 + " min" : interval + "s"}
    </span>
  );
}

export function Player({ c, preview = false }: { c: Camera; preview?: boolean }) {
  const [ready, setReady] = useState(false);
  if (c.feed.kind !== "player") return null;
  if (
    c.sample ||
    c.feed.format === "video" ||
    (c.feed.format === "hls" && !c.feed.partner && !c.feed.replay)
  )
    return <MediaPlayer c={c} preview={preview} />;
  if (c.feed.format === "hls") return <PartnerStream c={c} initial={c.feed.player} preview={preview} />;
  const player = c.feed.player;
  return (
    <iframe
      title={c.name + " live video"}
      src={player}
      className={
        "player" +
        (preview ? " ambient" : "") +
        (ready ? " loaded" : "") +
        (c.feed.partner ? " partner" : "")
      }
      referrerPolicy={c.feed.credit ? "no-referrer-when-downgrade" : "strict-origin-when-cross-origin"}
      allow="autoplay; fullscreen; picture-in-picture"
      allowFullScreen
      tabIndex={preview ? -1 : 0}
      aria-hidden={preview || undefined}
      sandbox={player.startsWith("/") ? "allow-scripts allow-presentation" : undefined}
      onLoad={() => setReady(true)}
    />
  );
}

interface Props {
  c: Camera;
  running: boolean;
  active: boolean;
  playing: boolean;
  starred: boolean;
  thumb: boolean;
  onStar: (c: Camera) => void;
  onOpen: (c: Camera) => void;
  report: (id: string, shown: boolean) => void;
  onRoad: (c: Camera) => void;
  engine: PlaybackMode;
  hold: boolean;
}
export function CameraTile({
  c,
  running,
  active,
  playing,
  starred,
  onStar,
  onOpen,
  report,
  onRoad,
  engine,
  hold,
  thumb,
}: Props) {
  const road = hasRoadPlayer(c);
  const automatic = automaticPlayer(c, engine);
  const playLocal = automatic && playing && (active || hold) && running;
  const direct = c.feed.kind === "player" && c.feed.wall;
  const credited = c.feed.kind === "player" && !!c.feed.partner;
  const [setNode, near] = useOnScreen<HTMLElement>("180px");
  const { frame, status } = useFrame(c, near && active, {
    size: thumb ? "thumb" : "preview",
    paused: !running,
  });
  const visible = useCallback(
    (node: HTMLElement | null) => {
      setNode(node);
      if (!node || !(direct || automatic)) return;
      const ob = new IntersectionObserver(
        ([entry]) => report(c.id, entry.isIntersecting && entry.intersectionRatio >= 0.12),
        {
          threshold: [0, 0.12],
        },
      );
      ob.observe(node);
      return () => {
        ob.disconnect();
        report(c.id, false);
      };
    },
    [c, report, setNode, automatic, direct],
  );
  const play =
    active &&
    running &&
    playing &&
    near &&
    c.feed.kind === "player" &&
    c.feed.wall &&
    (!needsRetry(status) || c.feed.partner);
  return (
    <article
      ref={visible}
      className={
        "tile " +
        status +
        (credited ? " credited" : "") +
        (credited && c.feed.kind === "player" && c.feed.credit ? " via-directory" : "") +
        (c.cropBottom ? " wlos" : "")
      }
      data-camera={c.id}
    >
      {playLocal && c.feed.kind === "external" ? (
        <div className="poster local-poster">{c.provider}</div>
      ) : (
        <Frame c={c} frame={frame} status={status} />
      )}
      {play && <Player c={c} preview />}
      {credited && <PlayerCredit c={c} />}
      {playLocal && <LocalVideo engine={engine} c={c} />}
      {road && engine === "web" && (
        <a
          className="web-road-credit"
          href={c.source}
          target="_blank"
          rel="noreferrer"
          title={c.name + " on DriveNC"}
        >
          DriveNC
        </a>
      )}
      <button
        className="open-tile"
        type="button"
        onClick={() => onOpen(c)}
        aria-label={"Open " + c.name + " · " + c.area}
        title={c.name + " · " + c.area}
      >
        {!playLocal &&
          !(play && c.feed.kind === "player" && c.feed.format === "hls") &&
          (!road || needsRetry(status) || !running) && (
            <Badge
              c={c}
              status={play && c.feed.kind === "player" && c.feed.partner ? "available" : status}
              frame={frame}
              video={play}
              paused={!running && (automatic || c.feed.kind !== "external")}
            />
          )}
        <span className="caption">
          <span className="name">{c.name}</span>
          <span className="location">
            <MapPin size={13} aria-hidden="true" />
            {c.area}
          </span>
        </span>
        <Expand size={17} className="expand" aria-hidden="true" />
      </button>
      {road && (!automatic || !playLocal) && (
        <button
          className={"tag play-road" + (needsRetry(status) || !running ? " offset" : "")}
          onClick={() => (automatic ? onOpen(c) : onRoad(c))}
          aria-label={"Play DriveNC video · " + c.name}
          title={automatic ? "Open live video" : "Play DriveNC video · preview refreshes every minute"}
        >
          <Play fill="currentColor" />
          <span>Video</span>
        </button>
      )}
      <Favorite c={c} starred={starred} onStar={onStar} />
    </article>
  );
}

export function Wall({
  engine,
  hold,
  roads,
  hidden,
  list,
  active,
  running,
  limit,
  stars,
  onOpen,
  onStar,
  fit,
}: {
  fit: boolean;
  engine: PlaybackMode;
  hold: boolean;
  roads: RoadControls;
  hidden: boolean;
  list: Camera[];
  active: boolean;
  running: boolean;
  limit: number;
  stars: ReadonlySet<string>;
  onOpen: Props["onOpen"];
  onStar: Props["onStar"];
}) {
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = grid.current;
    if (!fit || !el || hidden) return;
    function resize() {
      if (!el) return;
      // Fractional side gutters matter. clientWidth can round up just enough
      // for flexbox to push an entire column onto the next line.
      const { top, width } = el.getBoundingClientRect();
      const size = fitWall(width, window.innerHeight - top - window.scrollY - 12, list.length);
      el.style.setProperty("--wide", size.width + "px");
      el.style.setProperty("--high", size.height + "px");
      el.dataset.mini =
        size.width < 165 || size.height < 100
          ? "tiny"
          : size.width < 255 || size.height < 150
            ? "compact"
            : "normal";
    }
    const observer = new ResizeObserver(resize);
    observer.observe(el.parentElement!);
    window.addEventListener("resize", resize);
    resize();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", resize);
      delete el.dataset.mini;
    };
  }, [list.length, fit, hidden, roads.sessions.length]);
  const [visible, setVisible] = useState<Set<string>>(() => new Set());
  const report = useCallback((id: string, shown: boolean) => {
    setVisible((prev) => {
      if (prev.has(id) === shown) return prev;
      const copy = new Set(prev);
      if (shown) copy.add(id);
      else copy.delete(id);
      return copy;
    });
  }, []);
  let selectedRoads = 0;
  const playing = new Set(
    list
      .filter(
        (c) =>
          visible.has(c.id) && (engine !== "web" || !hasRoadPlayer(c) || ++selectedRoads <= roadLimit),
      )
      .slice(0, limit)
      .map((c) => c.id),
  );
  return (
    <div
      ref={grid}
      hidden={hidden}
      className={
        "camera-grid" +
        (fit ? " fitted" : "") +
        (roads.sessions.some((s) => s.group) ? " setup-grid" : "")
      }
    >
      {/* Sessions keep the same DOM nodes through enlargement, sorting and filtering. */}
      {roads.sessions.map((session) => (
        <RoadMonitor
          key={session.camera.id}
          session={session}
          controls={roads}
          hidden={!list.includes(session.camera)}
        />
      ))}
      {!hidden &&
        list
          .filter((c) => !roads.sessions.some((s) => s.camera.id === c.id))
          .map((c) => (
            <CameraTile
              key={c.id}
              c={c}
              thumb={fit && list.length > 50}
              running={running}
              active={active}
              playing={playing.has(c.id)}
              report={report}
              engine={engine}
              hold={hold}
              onRoad={roads.open}
              starred={stars.has(c.id)}
              onStar={onStar}
              onOpen={onOpen}
            />
          ))}
    </div>
  );
}
