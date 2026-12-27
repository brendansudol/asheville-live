export const categories = ["City", "Traffic", "Mountains", "Water"] as const;
export type Category = (typeof categories)[number];
export type Position = readonly [lat: number, lng: number];
type Images = { frame?: string; fullFrame?: string; refresh: number };
export type Feed =
  | (Images & {
      kind: "player";
      player: string;
      wall: boolean;
      localVideo?: boolean;
      credit?: string;
      partner?: boolean;
      format?: "hls" | "video" | "illustration";
      /** A provider-published recording or DVR. Never present it as current video. */
      replay?: string;
    })
  | (Images & { kind: "snapshot"; frame: string; driveNC?: { id: number; code: string } })
  | { kind: "external"; localVideo?: boolean };

export interface Camera {
  id: string;
  name: string;
  area: string;
  category: Category;
  coords: Position;
  precision: "site" | "approximate" | "area";
  provider: string;
  source: string;
  description: string;
  feed: Feed;
  tags?: string;
  sample?: boolean;
  cropBottom?: boolean;
  /** The configured player is a recording. Resolve the current stream on the server first. */
  resolveLive?: boolean;
}

export function hasRoadPlayer(c: Camera) {
  return c.feed.kind === "snapshot" && !!c.feed.driveNC;
}

export function localCamera(c: Camera) {
  return hasRoadPlayer(c) || (c.feed.kind !== "snapshot" && !!c.feed.localVideo);
}

export type PlaybackMode = "manual" | "helper" | "tab" | "web";

export function hasPlayButton(c: Camera): c is Camera & { feed: Extract<Feed, { kind: "player" }> } {
  return c.feed.kind === "player" && !!c.feed.localVideo;
}

export function automaticPlayer(c: Camera, mode: PlaybackMode) {
  if (mode === "web") return hasRoadPlayer(c);
  return mode === "helper" ? localCamera(c) : mode === "tab" && (hasRoadPlayer(c) || hasPlayButton(c));
}

// The provider's embedded map owns the session, including the controls that start video.
export function roadWidgetUrl(c: Camera) {
  if (!hasRoadPlayer(c)) throw new Error("Expected a DriveNC camera");
  const [lat, lng] = c.coords;
  return `https://www.drivenc.gov/Map/EmbeddedMap?lat=${lat}&lng=${lng}&zoom=17&layers=Cameras&size=1`;
}

export const downtown: Position = [35.5951, -82.5515];
export function miles(a: Position, b: Position = downtown) {
  const rad = Math.PI / 180;
  const lat = (b[0] - a[0]) * rad;
  const lng = (b[1] - a[1]) * rad;
  return (
    7917.6 *
    Math.asin(
      Math.sqrt(
        Math.sin(lat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(lng / 2) ** 2,
      ),
    )
  );
}

export type FrameSize = "thumb" | "preview" | "full";
export function frameUrl(id: string, size: FrameSize = "preview") {
  return `/api/frame?id=${encodeURIComponent(id)}${size === "preview" ? "" : "&size=" + size}`;
}
