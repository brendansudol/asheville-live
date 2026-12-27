"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCatalog } from "@/components/Catalog";
import { Badge, Frame, Player, useFrame } from "@/components/CameraTile";
import { LocalVideo, PlayerCredit, usePlaybackMode } from "@/components/LocalVideo";
import { automaticPlayer } from "@/lib/model";
import { useVisible } from "@/components/hooks";
import type { Camera } from "@/lib/model";

function Still({ c }: { c: Camera }) {
  const { frame, status } = useFrame(c, useVisible(), { size: "full" });
  return (
    <>
      <Frame c={c} frame={frame} status={status} />
      <div className="snapshot-stamp">
        <Badge c={c} frame={frame} status={status} />
      </div>
    </>
  );
}

// A distraction-free link for a single camera.
export default function Screen() {
  const { byId } = useCatalog();
  const c = byId.get(useSearchParams().get("camera") ?? "");
  const engine = usePlaybackMode();
  const visible = useVisible();
  if (!c || (c.feed.kind === "external" && !automaticPlayer(c, engine)))
    return <Link href="/">Return to the camera wall</Link>;
  return (
    <main className="single-screen" aria-label={c.name}>
      {c.feed.kind === "player" && !automaticPlayer(c, engine) ? (
        <>
          <Player c={c} />
          <PlayerCredit c={c} />
        </>
      ) : (
        c.feed.kind !== "external" && <Still c={c} />
      )}
      {engine === "web" && automaticPlayer(c, engine) && (
        <a className="player-credit" href={c.source} target="_blank" rel="noreferrer">
          NCDOT · DriveNC
        </a>
      )}
      {visible && automaticPlayer(c, engine) && <LocalVideo engine={engine} c={c} detail />}
    </main>
  );
}
