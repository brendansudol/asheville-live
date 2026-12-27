import type { Camera } from "../lib/model";
import { samples } from "./samples";

// This shape crosses the server/client boundary. The rest of the configuration
// (capture settings, image upstreams and widget IDs) stays on the server.
export interface DirectoryData {
  cameras: Camera[];
  traffic: string[];
  demo: boolean;
  weather: boolean;
}
export type Board = [county: string, page: number, ids: number[]];
export interface WallSettings extends DirectoryData {
  boards: Board[];
  river?: { primary: string; alternate: string };
  livePage?: { camera: string; key: string; path: string };
}
export const demo: WallSettings = {
  demo: true,
  weather: false,
  cameras: samples,
  traffic: samples.filter((c) => c.category === "Traffic").map((c) => c.id),
  boards: [],
};

export function browserDirectory(settings: WallSettings): DirectoryData {
  const { demo, traffic, weather } = settings;
  const cameras = settings.cameras.map((c): Camera => {
    if (c.feed.kind === "external" || c.sample) return c;
    const { feed } = c;
    // A card needs to know whether a poster exists. Only the frame route
    // needs the original image URL. Keep the media player and credits intact.
    const preview = "/api/frame?id=" + c.id;
    const layout = feed.frame?.startsWith("https://wlos.com/") ? { cropBottom: true } : {};
    if (feed.kind === "snapshot")
      return { ...c, ...layout, feed: { ...feed, frame: preview, fullFrame: undefined } };
    return {
      ...c,
      ...layout,
      ...(settings.livePage?.camera === c.id ? { resolveLive: true } : {}),
      feed: { ...feed, frame: feed.frame ? preview : undefined, fullFrame: undefined },
    };
  });
  return { demo, traffic, cameras, weather };
}
export function roadRows(settings: WallSettings) {
  return settings.cameras.flatMap((c) => {
    const road = c.feed.kind === "snapshot" ? c.feed.driveNC : undefined;
    return road ? [[road.id, c.name, c.area, c.coords[0], c.coords[1], road.code] as const] : [];
  });
}
