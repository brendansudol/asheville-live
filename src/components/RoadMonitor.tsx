import { useLayoutEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  ChevronLeft,
  Expand,
  Info,
  Maximize2,
  Minimize2,
  Pin,
  RefreshCw,
  SlidersHorizontal,
  Square,
  X,
} from "lucide-react";
import { roadWidgetUrl, type Camera } from "@/lib/model";

export type RoadSession = { camera: Camera; pinned: boolean; group?: boolean };
export type RoadFocus = { id: string; mode: "setup" | "large" } | null;
export interface RoadControls {
  sessions: RoadSession[];
  focus: RoadFocus;
  open: (c: Camera) => void;
  details: (c: Camera) => void;
  change: (focus: RoadFocus) => void;
  pin: (c: Camera) => void;
  stop: (c: Camera) => void;
}

// The provider sizes its medium map at 600 × 480. A camera's own video sits in the
// center of its dialog. Resize the view, never move or recreate its live iframe.
// "Controls" always returns to the complete, interactive map, including its attribution.
const map = { width: 600, height: 480, centerY: 240 };
const picture = { width: 393, height: 220, centerY: 243 };

export function RoadMonitor({
  session: { camera: c, pinned, group = false },
  controls,
  hidden,
}: {
  session: RoadSession;
  controls: RoadControls;
  hidden: boolean;
}) {
  const { focus, change, pin, stop } = controls;
  const mode = focus?.id === c.id ? focus.mode : null;
  const configuring = group || mode === "setup";
  const open = mode !== null;
  const [revision, reload] = useState(0);
  const [wide, setWide] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const dismiss = () => (pinned ? change(null) : stop(c));
  const setup = () => change({ id: c.id, mode: "setup" });
  const expand = () => change({ id: c.id, mode: "large" });
  useLayoutEffect(() => {
    if (!open) return;
    const node = dialog.current!;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    node.showModal();
    return () => {
      node.close();
      document.body.style.overflow = previous;
    };
  }, [open]);

  useLayoutEffect(() => {
    const el = screen.current!;
    const viewport = configuring ? map : picture;
    const fit = () => {
      const w = el.clientWidth,
        h = el.clientHeight;
      if (!w || !h) return;
      const scale = (open || configuring ? Math.min : Math.max)(w / viewport.width, h / viewport.height);
      el.style.setProperty("--widget-scale", String(scale));
      el.style.setProperty("--widget-center", -viewport.centerY + "px");
    };
    const ob = new ResizeObserver(fit);
    ob.observe(el);
    fit();
    return () => ob.disconnect();
  }, [open, configuring]);

  if (c.feed.kind !== "snapshot" || !c.feed.driveNC) return null;
  const code = c.feed.driveNC.code;
  return (
    <article
      className={"tile road-monitor" + (group ? " setup-map" : "")}
      data-camera={c.id}
      hidden={hidden && !open}
    >
      {group && (
        <div className="setup-heading">
          <div>
            <strong>{c.name}</strong>
            <a href={c.source} target="_blank" rel="noreferrer" title={"DriveNC " + code}>
              DriveNC · {c.feed.driveNC.id} <ArrowUpRight size={12} />
            </a>
          </div>
          <button
            className="icon-btn"
            onClick={() => reload((v) => v + 1)}
            aria-label={"Reload map · " + c.name}
            title="Reload map"
          >
            <RefreshCw size={15} />
          </button>
          <button
            className="icon-btn"
            onClick={() => stop(c)}
            aria-label={"Remove from setup · " + c.name}
            title="Remove from setup"
          >
            <X size={16} />
          </button>
        </div>
      )}
      <dialog
        open={group || undefined}
        className={"drive-window " + (configuring ? "configure" : "watch") + (wide ? " wide" : "")}
        ref={dialog}
        aria-hidden={(!open && !group) || undefined}
        inert={!open && !group}
        aria-label={"DriveNC · " + c.name}
        onCancel={(event) => {
          event.preventDefault();
          dismiss();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) dismiss();
        }}
      >
        <div className="drive-inner">
          {open && (
            <div className="viewer-head">
              <div className="viewer-title">
                <h2>{c.name}</h2>
                <p>DriveNC · {c.area}</p>
              </div>
              {!configuring && (
                <button
                  className="icon-btn"
                  aria-label={wide ? "Fit video" : "Expand video"}
                  onClick={() => setWide(!wide)}
                >
                  {wide ? <Minimize2 /> : <Maximize2 />}
                </button>
              )}
              <button className="icon-btn" aria-label="Close DriveNC" onClick={dismiss}>
                <X />
              </button>
            </div>
          )}
          {configuring && !group && (
            <div className="drive-guide">
              <p>
                <span>1</span> Select the blue camera in the center.
              </p>
              <p>
                <span>2</span> Wait for the picture, then select <strong>Show Video</strong>.
              </p>
              <p>
                <span>3</span> Once it moves, choose{" "}
                <strong>{pinned ? "View video" : "Pin to wall"}</strong>.
              </p>
            </div>
          )}
          <div className="drive-screen" ref={screen} inert={!configuring}>
            <iframe
              key={revision}
              title={"DriveNC map for " + c.name}
              src={roadWidgetUrl(c)}
              allow="autoplay; fullscreen; picture-in-picture"
              allowFullScreen
              width="600"
              height="480"
              tabIndex={configuring ? 0 : -1}
              referrerPolicy="strict-origin-when-cross-origin"
            />
          </div>
          {open && (
            <div className="drive-actions">
              {configuring ? (
                <>
                  <div className="drive-source">
                    <a href={c.source} target="_blank" rel="noreferrer" title="Open on DriveNC">
                      {code} <ArrowUpRight size={13} />
                    </a>
                  </div>
                  <button
                    className="icon-btn"
                    title="Reset the DriveNC map"
                    aria-label="Reload DriveNC map"
                    onClick={() => reload((v) => v + 1)}
                  >
                    <RefreshCw size={16} />
                  </button>
                  {pinned ? (
                    <button className="action primary" onClick={expand}>
                      <Expand /> View video
                    </button>
                  ) : (
                    <button className="action primary" onClick={() => pin(c)}>
                      <Pin /> Pin to wall
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button className="action" onClick={dismiss}>
                    <ChevronLeft /> Wall
                  </button>
                  <button className="action" onClick={setup}>
                    <SlidersHorizontal /> DriveNC controls
                  </button>
                  <button
                    className="action drive-details"
                    aria-label="Camera details"
                    onClick={() => controls.details(c)}
                  >
                    <Info /> <span>Details</span>
                  </button>
                  <button className="action drive-stop" onClick={() => stop(c)}>
                    <Square /> Stop
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </dialog>
      {!group && (
        <>
          <button
            className="open-tile"
            type="button"
            aria-label={"Expand DriveNC player · " + c.name}
            onClick={expand}
          >
            <span className="tag pinned-badge">
              <Pin /> DriveNC
            </span>
            <span className="caption">
              <span className="name">{c.name}</span>
              <span className="location">{c.area}</span>
            </span>
            <Expand size={17} className="expand" />
          </button>
          <button
            className="icon-btn star unpin"
            title="Stop this player"
            aria-label={"Stop DriveNC player · " + c.name}
            onClick={() => stop(c)}
          >
            <X />
          </button>
        </>
      )}
    </article>
  );
}
