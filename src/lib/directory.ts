import type { DirectoryData } from "../data/catalog";
import { categories, miles, hasRoadPlayer, type Category } from "./model";

const options = [
  "All types",
  "Video + snapshots",
  "Live video",
  "Direct players",
  "DriveNC players",
  "Snapshots",
  "Provider sites",
] as const;
export const orders = ["Featured", "Nearest first", "Name A–Z"] as const;
export const sizes = ["Large", "Standard", "Compact", "Dense", "Fit wall"] as const;
export type Density = (typeof sizes)[number];
export type PlaybackLimit = "One" | "Auto" | "All";
// Same axis order as a GeoJSON bounding box.
export type MapArea = readonly [west: number, south: number, east: number, north: number];
export interface Filters {
  category: Category | "All";
  kind: (typeof options)[number];
  order: (typeof orders)[number];
  search: string;
  saved: boolean;
  view: "wall" | "map";
  area: MapArea | null;
  layout: Density | null;
  selection?: string[];
}
export const initialFilters: Filters = {
  category: "All",
  kind: "All types",
  order: "Featured",
  search: "",
  saved: false,
  view: "wall",
  area: null,
  layout: null,
};
const layoutKey = (value: Density) => (value === "Fit wall" ? "fit" : value.toLowerCase());
const fold = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z0-9]+/g, "");
export function createDirectory(data: DirectoryData) {
  const { cameras, demo } = data;
  const byId = new Map(cameras.map((c) => [c.id, c]));
  const directory = cameras.map((c) => ({
    camera: c,
    distance: miles(c.coords),
    haystack: fold([c.name, c.area, c.tags, c.provider, c.id, c.category].join(" ")),
    kind:
      c.feed.kind === "external"
        ? "Provider sites"
        : c.feed.kind === "player"
          ? "Direct players"
          : hasRoadPlayer(c)
            ? "DriveNC players"
            : "Snapshots",
  }));
  const kinds = new Set(directory.map((entry) => entry.kind));
  const feedOptions = options.filter((value) => {
    if (value === "All types") return true;
    if (value === "Video + snapshots") return !demo;
    if (value === "Live video")
      return !demo && (kinds.has("Direct players") || kinds.has("DriveNC players"));
    return kinds.has(value);
  });

  function filterCameras(filters: Filters, stars: ReadonlySet<string>, local = false) {
    const terms = filters.search.trim().split(/\s+/).map(fold);
    const { area } = filters;
    const rank = filters.selection ? new Map(filters.selection.map((id, i) => [id, i])) : null;
    const filtered = directory.filter(
      ({ camera, haystack, kind }) =>
        (!rank || rank.has(camera.id)) &&
        (!filters.saved || stars.has(camera.id)) &&
        (!area ||
          (camera.coords[1] >= area[0] &&
            camera.coords[1] <= area[2] &&
            camera.coords[0] >= area[1] &&
            camera.coords[0] <= area[3])) &&
        (filters.category === "All" || camera.category === filters.category) &&
        (filters.kind === "All types" ||
          kind === filters.kind ||
          (local &&
            camera.feed.kind === "external" &&
            camera.feed.localVideo &&
            (filters.kind === "Video + snapshots" || filters.kind === "Live video")) ||
          (filters.kind === "Live video" && (kind === "Direct players" || kind === "DriveNC players")) ||
          (filters.kind === "Video + snapshots" && kind !== "Provider sites")) &&
        terms.every((term) => haystack.includes(term)),
    );
    if (rank && filters.order === "Featured")
      filtered.sort((a, b) => rank.get(a.camera.id)! - rank.get(b.camera.id)!);
    if (filters.order === "Name A–Z")
      filtered.sort((a, b) => a.camera.name.localeCompare(b.camera.name, "en", { numeric: true }));
    if (filters.order === "Nearest first") filtered.sort((a, b) => a.distance - b.distance);
    return filtered.map((e) => e.camera);
  }

  function readArea(value: string | null): MapArea | null {
    const parts = value?.split(",");
    if (!parts || parts.length !== 4 || parts.some((v) => !v.trim() || !Number.isFinite(Number(v))))
      return null;
    const [west, south, east, north] = parts.map(Number);
    return west >= -180 && west < east && east <= 180 && south >= -90 && south < north && north <= 90
      ? [west, south, east, north]
      : null;
  }

  function parseFilters(p: URLSearchParams): Filters {
    const ids = [
      ...new Set(
        p
          .get("cameras")
          ?.slice(0, 4500)
          .split(",")
          .filter((id) => byId.has(id)),
      ),
    ];
    return {
      ...(ids.length ? { selection: ids } : {}),
      category: categories.find((c) => c === p.get("category")) ?? "All",
      kind: feedOptions.find((c) => c === p.get("type")) ?? initialFilters.kind,
      order: orders.find((c) => c === p.get("order")) ?? initialFilters.order,
      view: p.get("view") === "map" ? "map" : "wall",
      saved: p.has("saved"),
      area: readArea(p.get("bbox")),
      layout: sizes.find((size) => layoutKey(size) === p.get("layout")) ?? null,
      search: p.get("q")?.slice(0, 100) ?? "",
    };
  }
  return { ...data, byId, feedOptions, filterCameras, parseFilters };
}
export function makeUrl(f: Filters, id?: string | null, pin?: string | null) {
  const p = new URLSearchParams();
  if (f.view === "map") p.set("view", f.view);
  if (f.saved) p.set("saved", "1");
  if (f.kind !== initialFilters.kind) p.set("type", f.kind);
  if (f.order !== initialFilters.order) p.set("order", f.order);
  if (f.category !== "All") p.set("category", f.category);
  if (f.area) p.set("bbox", f.area.join(","));
  if (f.selection?.length) p.set("cameras", f.selection.join(","));
  if (f.layout) p.set("layout", layoutKey(f.layout));
  if (f.search) p.set("q", f.search);
  if (pin && f.view === "map") p.set("pin", pin);
  if (id) p.set("camera", id);
  return p.size ? "/?" + p : "/";
}
export const timeFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});
