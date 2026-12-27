import { useEffect, useRef, useState } from "react";
import { Play, History, LoaderCircle } from "lucide-react";
import type { Camera } from "@/lib/model";
import type Hls from "hls.js";
import { useOnline } from "./hooks";

type Status = "buffering" | "loading" | "live" | "replay" | "paused" | "offline";
const labels = {
  loading: "Starting",
  buffering: "Buffering",
  live: "Live",
  replay: "Replay",
  paused: "Play",
  offline: "Video offline",
};

// Use the provider’s live player first. Any designated backup stays labeled
// Replay, even when its DVR playlist declares itself live.
export function PartnerStream({
  c,
  initial,
  preview,
}: {
  c: Camera;
  initial: string;
  preview: boolean;
}) {
  const element = useRef<HTMLVideoElement>(null);
  const online = useOnline();
  const [stage, setStatus] = useState<Status>("loading");
  const status = online ? stage : "offline";
  const [shown, setShown] = useState(false);
  const resolveLive = !!c.resolveLive;
  const backup = c.feed.kind === "player" ? c.feed.replay : undefined;
  useEffect(() => {
    const video = element.current;
    if (!video || !online) return;
    const controller = new AbortController();
    const signal = controller.signal;
    let engine: Hls | undefined;
    let retry = 0;
    let generation = 0;
    let startup = 0;
    let buffering = 0;
    let current = "";
    let archived = false;
    let failures = 0;
    const later = (delay: number) => {
      window.clearTimeout(retry);
      if (!signal.aborted)
        retry = window.setTimeout(() => {
          retry = 0;
          void choose();
        }, delay);
    };
    const choose = async () => {
      if (signal.aborted) return;
      if (!resolveLive) return void play(initial, false);
      const data = await fetch("/api/biltmore", {
        cache: "no-store",
        signal: AbortSignal.any([signal, AbortSignal.timeout(6600)]),
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      if (signal.aborted) return;
      if (data?.live && typeof data.live === "string") return void play(data.live, false);
      if (current !== initial) void play(initial, true);
      else later(300000);
    };
    const play = async (url: string, replay: boolean) => {
      if (signal.aborted) return;
      const attempt = ++generation;
      const valid = () => !signal.aborted && generation === attempt;
      current = url;
      archived = replay;
      window.clearTimeout(startup);
      window.clearTimeout(buffering);
      window.clearTimeout(retry);
      retry = 0;
      engine?.destroy();
      engine = undefined;
      video.removeAttribute("src");
      video.load();
      video.loop = replay && !backup;
      video.muted = true;
      setStatus("loading");
      setShown(false);
      const failed = () => {
        if (!valid()) return;
        if (resolveLive && !replay) return void play(initial, true);
        if (backup && !replay) return void play(backup, true);
        ++generation;
        window.clearTimeout(buffering);
        window.clearTimeout(startup);
        engine?.destroy();
        current = "";
        setStatus("offline");
        setShown(false);
        // A segment can expire while switching between grid and detail.
        // Retry once quickly, then back off while the provider is offline.
        later(++failures === 1 ? 4200 : 60000);
      };
      const start = () => {
        if (!valid()) return;
        void video.play().catch((err) => {
          if (!valid() || err?.name === "AbortError") return;
          if (err?.name === "NotAllowedError") {
            window.clearTimeout(startup);
            setStatus("paused");
            return;
          }
          failed();
        });
      };
      let playing = false;
      video.onplaying = () => {
        if (!valid()) return;
        playing = true;
        window.clearTimeout(buffering);
        window.clearTimeout(startup);
        failures = 0;
        setShown(true);
        setStatus(archived ? "replay" : "live");
        // A short looping recording may fire "playing" every few seconds.
        // Keep the first scheduled recheck so it cannot slip indefinitely.
        if ((resolveLive || backup) && archived && !retry) later(300000);
      };
      video.onwaiting = () => {
        if (!valid() || !playing || video.paused) return;
        playing = false;
        buffering = window.setTimeout(() => {
          if (!valid() || video.paused || video.readyState >= 3) return;
          if (!archived) setStatus("buffering");
          startup = window.setTimeout(failed, 24000);
        }, 2700);
      };
      video.onpause = () => {
        if (valid() && video.readyState >= 2) {
          window.clearTimeout(buffering);
          window.clearTimeout(startup);
        }
        if (valid() && video.readyState >= 2 && !video.ended && !archived) setStatus("paused");
      };
      video.onended = () => {
        if (valid() && (!archived || backup)) failed();
      };
      video.onerror = failed;
      startup = window.setTimeout(failed, 24000);
      try {
        // Some versions of Chrome advertise native HLS, then issue a byte
        // range on a gzipped manifest when a tile is reopened. The publisher
        // returns an undecodable 206. Prefer full-manifest MSE loads there.
        const native = video.canPlayType("application/vnd.apple.mpegurl");
        const Player = native && !window.MediaSource ? null : (await import("hls.js")).default;
        if (!valid()) return;
        if (!Player?.isSupported()) {
          if (!native) return failed();
          video.src = url;
          start();
          return;
        }
        const hls = (engine = new Player({
          maxBufferLength: preview ? 10 : 18,
          maxMaxBufferLength: preview ? 20 : 40,
          maxBufferSize: preview ? 5000000 : 15000000,
          backBufferLength: preview ? 0 : 10,
          capLevelToPlayerSize: true,
          lowLatencyMode: false,
        }));
        hls.on(Player.Events.ERROR, (_event, data) => {
          if (!valid() || !data.fatal) return;
          // A stopped DVR playlist can still have playable buffered footage.
          // Let that finish under the Replay badge, then retry the live source.
          if (backup && replay && playing && video.readyState >= 2 && !video.error) {
            const ranges = video.buffered;
            const remaining = ranges.length ? ranges.end(ranges.length - 1) - video.currentTime : 0;
            later(Math.max(3000, Math.min(35000, remaining * 1000 + 900)));
          } else failed();
        });
        hls.on(Player.Events.LEVEL_LOADED, (_event, data) => {
          if (valid() && !data.details.live) {
            archived = true;
            video.loop = true;
            if (!video.paused && video.readyState >= 2) setStatus("replay");
          }
        });
        hls.on(Player.Events.MANIFEST_PARSED, start);
        hls.loadSource(url);
        hls.attachMedia(video);
      } catch {
        failed();
      }
    };
    void choose();
    return () => {
      controller.abort();
      window.clearTimeout(retry);
      window.clearTimeout(startup);
      window.clearTimeout(buffering);
      video.onerror = video.onplaying = video.onended = video.onpause = video.onwaiting = null;
      engine?.destroy();
      video.removeAttribute("src");
      video.load();
    };
  }, [initial, resolveLive, preview, online, backup]);
  return (
    <div
      className={"partner-stream" + (preview ? "" : " interactive")}
      data-state={status}
      data-shown={online && shown ? "yes" : "no"}
    >
      <video
        ref={element}
        aria-label={c.name + " · " + c.provider}
        muted
        playsInline
        controls={!preview}
        tabIndex={preview ? -1 : 0}
      />
      <span
        className={"tag " + status}
        title={status === "replay" ? "Provider recording · live feed unavailable" : labels[status]}
      >
        {status === "loading" || status === "buffering" ? (
          <LoaderCircle className="turning" />
        ) : status === "replay" ? (
          <History />
        ) : status === "live" ? (
          <span className="signal-dot" />
        ) : null}
        {online ? labels[status] : "No connection"}
      </span>
      {!preview && status === "offline" && (
        <div className="stream-unavailable" role="status">
          <span>{c.provider} video unavailable</span>
          <small>{online ? "Retrying automatically" : "Waiting for a connection"}</small>
        </div>
      )}
      {!preview && status === "paused" && (
        <button
          type="button"
          className="action primary start-now"
          onClick={() => void element.current?.play().catch(() => {})}
        >
          <Play />
          Play video
        </button>
      )}
    </div>
  );
}
