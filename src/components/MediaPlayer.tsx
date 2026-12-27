import { useEffect, useRef, useState } from "react";
import type { Camera } from "@/lib/model";
import { useOnline } from "./hooks";

export function MediaPlayer({ c, preview = false }: { c: Camera; preview?: boolean }) {
  const online = useOnline();
  const feed = c.feed;
  if (feed.kind !== "player") return null;
  if (feed.format === "illustration")
    return (
      <img
        className="scene-media"
        src={feed.player}
        alt={c.name + " · Animated illustration"}
        draggable={false}
      />
    );
  if (!online) return <span className="playback-notice">Offline</span>;
  return (
    <Video
      src={feed.player}
      hls={feed.format === "hls"}
      preview={preview}
      poster={feed.frame}
      name={c.name}
    />
  );
}

function Video({
  src,
  hls,
  name,
  poster,
  preview,
}: {
  src: string;
  hls: boolean;
  name: string;
  poster?: string;
  preview: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [state, update] = useState<"loading" | "playing" | "blocked" | "error">("loading");
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let ended = false;
    let dispose = () => {};
    const fail = () => {
      if (!ended) update("error");
    };
    const start = () => {
      if (!ended)
        void video.play().catch((e) => {
          if (!ended && e.name !== "AbortError")
            update(e.name === "NotAllowedError" ? "blocked" : "error");
        });
    };
    video.addEventListener("error", fail);
    if (hls && !video.canPlayType("application/vnd.apple.mpegurl")) {
      void import("hls.js")
        .then(({ default: Hls }) => {
          if (ended) return;
          if (!Hls.isSupported()) {
            fail();
            return;
          }
          const driver = new Hls({ maxBufferLength: preview ? 8 : 20, capLevelToPlayerSize: true });
          dispose = () => driver.destroy();
          driver.on(Hls.Events.ERROR, (_, error) => {
            if (error.fatal) fail();
          });
          driver.on(Hls.Events.MANIFEST_PARSED, start);
          driver.attachMedia(video);
          driver.loadSource(src);
        })
        .catch(fail);
    } else {
      video.src = src;
      start();
    }
    return () => {
      ended = true;
      video.removeEventListener("error", fail);
      dispose();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [src, hls, preview]);
  return (
    <>
      <video
        ref={ref}
        className="scene-media"
        muted
        crossOrigin={hls ? "anonymous" : undefined}
        playsInline
        controls={!preview}
        poster={poster}
        aria-label={name + " video"}
        onPlaying={() => update("playing")}
      />
      {state === "error" && <span className="playback-notice">Video unavailable</span>}
      {state === "blocked" && (
        <span className="playback-notice">{preview ? "Open to play" : "Press play to start"}</span>
      )}
    </>
  );
}
