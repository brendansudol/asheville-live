import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  X,
} from "lucide-react";
import { initialFilters, makeUrl, timeFormat } from "@/lib/directory";
import { hasRoadPlayer, automaticPlayer, miles, type Camera, type PlaybackMode } from "@/lib/model";
import { useCatalog } from "@/components/Catalog";
import { Badge, Favorite, Frame, Player, useFrame } from "./CameraTile";
import { useVisible } from "./hooks";
import { LocalVideo, PlayerCredit, reloadPlayer } from "./LocalVideo";

export function Dialog({
  label,
  onClose,
  children,
  className,
}: {
  label: string;
  onClose: () => void;
  children: ReactNode;
  className: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current!;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    element.showModal();
    return () => {
      element.close();
      document.body.style.overflow = prev;
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={label}
      className={className}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="dialog-inner">{children}</div>
    </dialog>
  );
}
function CopyLink({ c }: { c: Camera }) {
  const [state, setState] = useState<"done" | "manual" | "idle">("idle");
  useEffect(() => {
    if (state === "done") {
      const timer = setTimeout(() => setState("idle"), 2100);
      return () => clearTimeout(timer);
    }
  }, [state]);
  const href = makeUrl(initialFilters, c.id);
  const share = async () => {
    try {
      await navigator.clipboard.writeText(new URL(href, location.href).href);
      setState("done");
    } catch {
      setState("manual");
    }
  };
  return state === "manual" ? (
    <input
      className="copy-input"
      aria-label="Camera link"
      readOnly
      value={new URL(href, location.href).href}
      onFocus={(e) => e.currentTarget.select()}
      autoFocus
    />
  ) : (
    <button className="action" onClick={share}>
      {state === "done" ? <Check /> : <Copy />}
      {state === "done" ? "Copied" : "Copy link"}
    </button>
  );
}

function SnapshotView({ c, retry }: { c: Camera; retry: number }) {
  const visible = useVisible();
  const { frame, status } = useFrame(c, visible, { size: "full", attempt: retry });
  return (
    <>
      <Frame c={c} frame={frame} status={status} />
      <div className="snapshot-stamp">
        {c.feed.kind === "player" && c.feed.partner && frame ? (
          <span className="tag">Preview</span>
        ) : (
          <Badge c={c} status={status} frame={frame} />
        )}
        {frame && !c.sample && !(c.feed.kind === "player" && c.feed.partner) && (
          <span>
            {frame.modified ? "Updated" : "Checked"} {timeFormat.format(frame.modified ?? frame.checked)}
          </span>
        )}
      </div>
    </>
  );
}

function FeedView({
  c,
  onRoad,
  engine,
}: {
  c: Camera;
  engine: PlaybackMode;
  onRoad: (c: Camera) => void;
}) {
  const visible = useVisible();
  const auto = automaticPlayer(c, engine);
  const direct = c.feed.kind === "player";
  const [mode, change] = useState<"player" | "preview" | "controls">();
  const [retry, refresh] = useState(0);
  const video = mode !== "preview" && (direct || auto);
  const linked = auto && mode !== "controls";
  const poster = c.feed.kind === "player" && c.feed.partner;
  if (c.feed.kind === "external" && !auto)
    return (
      <div className="viewer-media">
        <div className="host-view">
          <h3>{c.name}</h3>
          <a className="action primary" href={c.source} target="_blank" rel="noreferrer">
            Watch on {c.provider} <ArrowUpRight size={15} />
          </a>
        </div>
      </div>
    );
  return (
    <>
      <div className="viewer-media">
        {video && direct && !linked ? (
          <Player key={retry} c={c} />
        ) : c.feed.kind !== "external" ? (
          <SnapshotView c={c} retry={retry} />
        ) : (
          <div className="poster local-poster">{c.provider}</div>
        )}
        {video && linked && visible && <LocalVideo engine={engine} c={c} detail />}
      </div>
      <div className="feed-controls">
        <div className="feed-kind">
          {c.sample ? (
            video ? (
              "Illustrated demo · Animation"
            ) : (
              "Illustrated demo · Preview"
            )
          ) : video ? (
            <>
              {!linked && c.feed.kind === "player" && !c.feed.format && <span className="signal-dot" />}
              {linked
                ? c.provider === "NCDOT"
                  ? "DriveNC"
                  : "Local player"
                : c.feed.kind === "player" && c.feed.format
                  ? "Video"
                  : "Live video"}{" "}
              <PlayerCredit c={c} />
            </>
          ) : c.feed.kind !== "external" ? (
            poster ? (
              <>Player preview</>
            ) : (
              <>Snapshot · refreshes every {c.feed.refresh / 60} min</>
            )
          ) : null}
        </div>
        {hasRoadPlayer(c) && (
          <button className={"action start-road" + (auto ? "" : " primary")} onClick={() => onRoad(c)}>
            {auto ? (
              "Manual player"
            ) : (
              <>
                <Play fill="currentColor" /> Play video
              </>
            )}
          </button>
        )}
        {auto && direct && video && (
          <button onClick={() => change(linked ? "controls" : "player")}>
            {linked ? "Player controls" : "Autoplay"}
          </button>
        )}
        {(direct || auto) && c.feed.kind !== "external" && c.feed.frame && (
          <button onClick={() => change(video ? "preview" : "player")}>
            {video
              ? poster || c.sample
                ? "Show preview"
                : "Show snapshot"
              : c.sample
                ? "Animate"
                : "Play video"}
          </button>
        )}
        <button
          title="Reload feed"
          aria-label="Reload feed"
          onClick={() => (video && linked ? reloadPlayer(c.id, engine) : refresh((r) => r + 1))}
        >
          <RefreshCw size={15} />
        </button>
      </div>
    </>
  );
}
interface Props {
  engine: PlaybackMode;
  c: Camera;
  list: Camera[];
  onSelect: (c: Camera) => void;
  onMap: () => void;
  onRoad: (c: Camera) => void;
  onClose: () => void;
  starred: boolean;
  onStar: (c: Camera) => void;
}
export function Viewer({ engine, c, list, onSelect, onMap, onRoad, onClose, onStar, starred }: Props) {
  const [wide, setWide] = useState(false);
  const [tour, setTour] = useState(false);
  const visible = useVisible();
  const index = list.findIndex((item) => item.id === c.id);
  const pool = useMemo(() => (index < 0 ? [c, ...list] : list), [c, index, list]);
  const i = Math.max(0, index);
  const step = (dir: number) => onSelect(pool[(i + pool.length + dir) % pool.length]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.altKey || e.metaKey || e.ctrlKey || e.target instanceof HTMLInputElement) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        step(e.key === "ArrowLeft" ? -1 : 1);
      }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });
  useEffect(() => {
    if (!tour || !visible || pool.length < 2) return;
    const timer = setTimeout(() => onSelect(pool[(i + 1) % pool.length]), 20000);
    return () => clearTimeout(timer);
  }, [tour, visible, pool, i, onSelect]);
  const where = c.sample
    ? "Example pin"
    : c.precision === "area"
      ? "Area only"
      : c.precision === "approximate"
        ? "Approximate pin"
        : "Camera location";
  const coord = c.coords
    .map(
      (n, j) =>
        Math.abs(n).toFixed(c.precision === "area" ? 2 : 4) +
        "° " +
        (j === 0 ? (n < 0 ? "S" : "N") : n < 0 ? "W" : "E"),
    )
    .join("  ");
  return (
    <Dialog onClose={onClose} label={c.name} className={"viewer" + (wide ? " wide" : "")}>
      <div className="viewer-head">
        <div className="viewer-title">
          <h2>{c.name}</h2>
          <p>
            <MapPin size={14} />
            {c.area}
          </p>
        </div>
        <Favorite c={c} onStar={onStar} starred={starred} />
        <button
          className="icon-btn wide-btn"
          aria-label={wide ? "Fit viewer" : "Expand viewer"}
          title={wide ? "Fit viewer" : "Expand viewer"}
          onClick={() => setWide(!wide)}
        >
          {wide ? <Minimize2 /> : <Maximize2 />}
        </button>
        <button className="icon-btn" aria-label="Close viewer" title="Close (Esc)" onClick={onClose}>
          <X />
        </button>
      </div>
      <FeedView engine={engine} key={c.id} c={c} onRoad={onRoad} />
      <div className="viewer-info">
        <div className="pager">
          <button
            disabled={pool.length < 2}
            className="icon-btn"
            aria-label="Previous camera"
            title="Previous camera (←)"
            onClick={() => step(-1)}
          >
            <ChevronLeft />
          </button>
          <span>
            {i + 1} / {pool.length}
          </span>
          <button
            disabled={pool.length < 2}
            className="icon-btn"
            aria-label="Next camera"
            title="Next camera (→)"
            onClick={() => step(1)}
          >
            <ChevronRight />
          </button>
          {pool.length > 1 && (
            <button
              className="tour"
              aria-pressed={tour}
              onClick={() => setTour(!tour)}
              title="Advance every 20 seconds"
            >
              {tour ? <Pause /> : <Play />}
              {tour ? "Stop tour" : "Tour"}
            </button>
          )}
        </div>
        <div className="detail-copy">
          <p>{c.description}</p>
          <span>
            {where} · {coord} · {miles(c.coords).toFixed(1)} mi from downtown
          </span>
        </div>
        <div className="actions">
          <button className="action primary" onClick={onMap}>
            <MapIcon />
            Show on map
          </button>
          <CopyLink c={c} key={c.id} />
          <a className="action source" target="_blank" rel="noreferrer" href={c.source}>
            {c.sample ? "View illustration" : c.provider === "NCDOT" ? "Watch on DriveNC" : c.provider}
            <ArrowUpRight />
          </a>
        </div>
      </div>
    </Dialog>
  );
}

export function About({ onClose, engine }: { engine: PlaybackMode; onClose: () => void }) {
  const { cameras, demo, weather } = useCatalog();
  const roads = cameras.filter(hasRoadPlayer).length;
  const photos = cameras.filter((c) => c.feed.kind === "snapshot").length - roads;
  const players = cameras.filter((c) => c.feed.kind === "player").length;
  return (
    <Dialog label="About this wall" className="about" onClose={onClose}>
      <div className="viewer-head">
        <h2>About this wall</h2>
        <button className="icon-btn" aria-label="Close" onClick={onClose}>
          <X />
        </button>
      </div>
      <div className="prose">
        {demo ? (
          <p>These {cameras.length} scenes are generated illustrations. Map pins mark example areas.</p>
        ) : (
          <>
            <p>
              {cameras.length} {cameras.length === 1 ? "view" : "views"} around Asheville.{" "}
              {[
                roads && roads + " DriveNC cameras",
                players && players + " video players",
                photos && photos + " photo feeds",
                cameras.length > roads + players + photos &&
                  cameras.length - roads - players - photos + " source links",
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <h3>Playback</h3>
            <p>
              Videos start muted. To save data, choose <b>Wall layout → Autoplay video → One</b>. The
              circular arrow shows how often a photo refreshes. <b>Replay</b> means recorded footage.
            </p>
            {roads > 0 && (
              <>
                <p>
                  {engine === "web" ? (
                    <>
                      Up to eight DriveNC cameras play at once. They can take a few minutes to start.
                      Open a camera to give it priority. If it stalls, try <b>Retry video</b> or{" "}
                      <b>Manual player</b>.
                    </>
                  ) : engine === "manual" ? (
                    <>
                      Select <b>Video</b> on a traffic camera or <b>Set up videos</b> for several. On the
                      map, choose the center camera, then <b>Show Video</b> and <b>Pin to wall</b>.
                      Pinned players keep using data until you pause or choose <b>Stop DriveNC</b>.
                    </>
                  ) : (
                    <>
                      DriveNC cameras start in batches. Open one to give it priority. If it stalls, try{" "}
                      <b>Manual player</b>.
                    </>
                  )}
                </p>
                <p>
                  Views can be delayed. Check{" "}
                  <a href="https://www.drivenc.gov/" target="_blank" rel="noreferrer">
                    DriveNC
                  </a>{" "}
                  before traveling.
                </p>
              </>
            )}
            {weather && (
              <p>
                Weather from{" "}
                <a
                  href="https://www.weather.gov/wrh/timeseries?site=KAVL"
                  target="_blank"
                  rel="noreferrer"
                >
                  NWS at Asheville Regional Airport
                </a>
                .
              </p>
            )}
            <p>Providers own their imagery. This wall does not record video.</p>
          </>
        )}
        <h3>Wall and map</h3>
        <p>
          Star a view to save it on this device. Share a selection, or zoom on the map and choose{" "}
          <b>Wall</b> to see just that area. Some pins are approximate.
        </p>
        <p>
          Use <kbd>/</kbd> to search and <kbd>?</kbd> for help. In a camera, use the arrow keys to switch
          views and <kbd>Esc</kbd> to close. <b>Tour</b> advances every 20 seconds.
        </p>
        <p>
          <a href="/api/cameras" download="asheville-cameras.geojson">
            Download camera locations (GeoJSON)
          </a>
        </p>
      </div>
    </Dialog>
  );
}
