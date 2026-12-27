import { useSyncExternalStore } from "react";
import { countVideo, listenForVideo, playBlocked } from "@/lib/web-wall";

export function TrafficCount() {
  const [total, live, blocked] = useSyncExternalStore(listenForVideo, countVideo, () => "0,0,0")
    .split(",")
    .map(Number);
  if (!total) return null;
  if (blocked) return <button onClick={playBlocked}>Play videos</button>;
  return (
    <span role="status" className="web-count">
      <span aria-hidden="true" className={"signal-dot" + (live ? "" : " pending-dot")} />
      <span>
        <span className="count-name">DriveNC · </span>
        {live} of {total} live
      </span>
    </span>
  );
}
