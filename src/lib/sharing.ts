import { initialFilters, makeUrl, type createDirectory, type Density, type Filters } from "./directory";

export type LinkOption = {
  kind: "current" | "visible" | "traffic";
  title: string;
  note: string;
  href: string;
};

export function withSharing(directory: ReturnType<typeof createDirectory>) {
  const { traffic: townRoads, parseFilters } = directory;
  const trafficWall: Filters = townRoads.length
    ? { ...initialFilters, selection: townRoads, layout: "Fit wall" }
    : initialFilters;

  function fromLocation(pathname: string, params: URLSearchParams) {
    const parsed = parseFilters(params);
    if (pathname !== "/traffic" || parsed.selection || !townRoads.length) return parsed;
    return { ...parsed, layout: parsed.layout ?? trafficWall.layout, selection: townRoads };
  }

  function numberOf(n: number) {
    return n + " camera" + (n === 1 ? "" : "s");
  }

  function selected(ids: string[], layout: Density) {
    return layout === "Fit wall" && ids.join(",") === townRoads.join(",")
      ? "/traffic"
      : makeUrl({ ...initialFilters, selection: ids, layout });
  }

  // A link to favorites must contain this person's cameras. The recipient's
  // saved list and playback preferences always stay on their own device.
  function shareOptions(
    f: Filters,
    layout: Density,
    list: string[],
    visible: string[],
    pin?: string,
  ): LinkOption[] {
    const options: LinkOption[] = [];
    const wall = f.view === "wall";
    const preset = wall && layout === "Fit wall" && list.join(",") === townRoads.join(",");
    if (list.length) {
      const localSelection = f.saved || !!f.search;
      const href = preset
        ? "/traffic"
        : makeUrl(
            {
              ...(localSelection ? { ...initialFilters, view: f.view, selection: list } : f),
              layout: wall ? layout : null,
            },
            null,
            pin && list.includes(pin) ? pin : null,
          );
      options.push({
        kind: "current",
        title: !wall
          ? "This map"
          : preset
            ? "Asheville traffic"
            : f.saved
              ? "My favorites"
              : "This wall",
        note: numberOf(list.length) + (wall ? " · " + layout : ""),
        href,
      });
    }
    if (wall && visible.length && visible.length < list.length) {
      const href = selected(visible, "Fit wall");
      options.push({
        kind: "visible",
        title: "On screen now",
        note: numberOf(visible.length) + " · Fit wall",
        href,
      });
    }
    if (townRoads.length && !options.some((o) => o.href === "/traffic"))
      options.push({
        kind: "traffic",
        title: "Asheville traffic",
        note: numberOf(townRoads.length) + " · Fit wall",
        href: "/traffic",
      });
    return options;
  }
  return { ...directory, townRoads, trafficWall, shareOptions, fromLocation };
}
