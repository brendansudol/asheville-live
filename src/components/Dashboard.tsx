"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronUp, Info, Pin, PanelsTopLeft, SearchX, Star, X } from "lucide-react";
import { useCatalog } from "@/components/Catalog";
import { hasRoadPlayer, type Camera } from "@/lib/model";
import {
  initialFilters,
  makeUrl,
  sizes,
  type Density,
  type Filters,
  type PlaybackLimit,
} from "@/lib/directory";
import { useFullScreen, usePreference, useQuery, useVisible } from "./hooks";
import type { LinkOption } from "@/lib/sharing";
import { TrafficCount } from "./TrafficCount";
import { Share } from "./Share";
import { Header, Tools } from "./Tools";
import { Wall } from "./CameraTile";
import { usePlaybackMode } from "./LocalVideo";
import { About, Viewer } from "./Viewer";
import type { RoadFocus, RoadSession, RoadControls } from "./RoadMonitor";

const CameraMap = dynamic(() => import("./CameraMap"), {
  ssr: false,
  loading: () => <div className="map-loading skeleton">Loading map…</div>,
});
const noStars: string[] = [];
const validStars = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((id) => typeof id === "string");
const isDensity = (v: unknown): v is Density => sizes.some((s) => s === v);
const isLimit = (v: unknown): v is PlaybackLimit => v === "Auto" || v === "All" || v === "One";
const isBool = (v: unknown): v is boolean => typeof v === "boolean";

export default function Dashboard({ traffic = false }: { traffic?: boolean }) {
  const { byId, filterCameras, trafficWall, fromLocation, shareOptions } = useCatalog();
  const [filters, setFilters] = useState<Filters>(traffic ? trafficWall : initialFilters);
  const [links, setLinks] = useState<LinkOption[] | null>(null);
  const [selection, setSelection] = useState<Camera | null>(null);
  const [pin, setPin] = useState<Camera | null>(null);
  const [about, setAbout] = useState(false);
  // Quick peeks should not force the rest of a live wall to rejoin the queue.
  // Never start a background wall for a linked camera or a hidden tab.
  const [peek, keepWall] = useState(false);
  const [paused, setPaused] = useState(false);
  const [sessions, setSessions] = useState<RoadSession[]>([]);
  const [focus, setFocus] = useState<RoadFocus>(null);
  const [pinsOnly, setPinsOnly] = useState(false);
  const pinned = sessions.filter((s) => s.pinned);
  const group = sessions.filter((s) => s.group);
  const arranging = group.length > 0;
  const onlyPinned = !arranging && pinsOnly && pinned.length > 0;
  const [ids, saveStars] = usePreference<string[]>("avl.favorites.v1", noStars, validStars);
  const [preferredDensity, saveDensity] = usePreference<Density>(
    "avl.density.v1",
    "Standard",
    isDensity,
  );
  const density = filters.layout ?? preferredDensity;
  const [autoplay, saveAutoplay] = usePreference("avl.autoplay.v1", true, isBool);
  const small = useQuery("(max-width: 760px)");
  const engine = usePlaybackMode();
  const local = engine !== "manual";
  const [localLimit, saveLimit] = usePreference<PlaybackLimit>("avl.video-limit.v2", "All", isLimit);
  const [sessionLimit, setSessionLimit] = useState<PlaybackLimit>(
    process.env.NEXT_PUBLIC_HOSTED === "1" ? "All" : "Auto",
  );
  const playback = local ? localLimit : sessionLimit;
  const setPlayback = local ? saveLimit : setSessionLimit;
  const automaticLimit = local ? (small ? 4 : 8) : small ? 2 : 4;
  const limit = playback === "One" ? 1 : playback === "All" ? Infinity : automaticLimit;
  const reduce = useQuery("(prefers-reduced-motion: reduce), (prefers-reduced-data: reduce)");
  const [override, setOverride] = useState(false);
  const enabled = autoplay && (!reduce || override);
  const stars = useMemo(() => new Set(ids.filter((id) => byId.has(id))), [byId, ids]);
  const saved = filters.saved ? stars : null;
  const list = useMemo(
    () => filterCameras(filters, saved ?? new Set(), engine === "helper"),
    [filterCameras, filters, saved, engine],
  );
  const input = useRef<HTMLInputElement>(null);
  const visible = useVisible();
  const full = useFullScreen();
  const [up, showUp] = useState(false);

  useEffect(() => {
    function read() {
      keepWall(false);
      setFocus(null);
      setPinsOnly(false);
      setSessions((old) => (old.some((s) => !s.pinned) ? old.filter((s) => s.pinned) : old));
      const params = new URLSearchParams(location.search);
      const parsed = fromLocation(location.pathname, params);
      setFilters((old) => (makeUrl(old) === makeUrl(parsed) ? old : parsed));
      setSelection(byId.get(params.get("camera") ?? "") ?? null);
      setPin(byId.get(params.get("pin") ?? "") ?? null);
    }
    read();
    const keyboard = (e: KeyboardEvent) => {
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        document.querySelector("dialog[open]") ||
        e.target instanceof HTMLInputElement
      )
        return;
      if (e.key === "?") {
        e.preventDefault();
        setAbout(true);
      }
      if (e.key === "/") {
        e.preventDefault();
        window.scrollTo({ top: 0 });
        input.current?.focus();
      }
    };
    const scroll = () => showUp(window.scrollY > 700);
    window.addEventListener("scroll", scroll, { passive: true });
    window.addEventListener("popstate", read);
    window.addEventListener("keydown", keyboard);
    return () => {
      window.removeEventListener("scroll", scroll);
      window.removeEventListener("popstate", read);
      window.removeEventListener("keydown", keyboard);
    };
  }, [byId, fromLocation]);
  const change = useCallback(
    (delta: Partial<Filters>) => {
      const next = { ...filters, ...delta };
      // A category button exits the starter wall. Otherwise City and Water
      // would search within the traffic preset and always be empty.
      if (
        !!trafficWall.selection &&
        filters.selection?.join(",") === trafficWall.selection.join(",") &&
        (delta.category || delta.saved === true) &&
        !delta.selection
      ) {
        next.selection = undefined;
        next.layout = null;
      }
      if (delta.layout === undefined) setPinsOnly(false);
      setSessions((old) => (old.some((s) => s.group) ? old.filter((s) => !s.group) : old));
      setFilters(next);
      setPin(null);
      window.history.replaceState(null, "", makeUrl(next));
      window.scrollTo({ top: 0 });
    },
    [filters, trafficWall],
  );
  const selectPin = useCallback(
    (c: Camera | null) => {
      setPin(c);
      window.history.replaceState(null, "", makeUrl(filters, null, c?.id));
    },
    [filters],
  );
  const show = useCallback(
    (camera: Camera) => {
      if (!selection && filters.view === "wall") keepWall(true);
      if (!selection)
        window.history.pushState({ openedFromWall: true }, "", makeUrl(filters, camera.id, pin?.id));
      else
        window.history.replaceState(
          { openedFromWall: history.state?.openedFromWall },
          "",
          makeUrl(filters, camera.id, pin?.id),
        );
      setSelection(camera);
    },
    [filters, selection, pin],
  );
  function close() {
    if (history.state?.openedFromWall) {
      history.back();
      return;
    }
    setSelection(null);
    history.replaceState(null, "", makeUrl(filters, null, pin?.id));
  }
  const endRoads = () => {
    setSessions([]);
    setFocus(null);
    setPinsOnly(false);
  };
  // A regular browser cannot operate DriveNC's cross-origin map. Prepare
  // several real maps together and keep each one mounted for the entire
  // transition. A group action is explicit and never asserts playback.
  const setupChoices =
    engine === "manual" &&
    filters.view === "wall" &&
    (filters.category === "Traffic" ||
      filters.kind === "DriveNC players" ||
      filters.selection ||
      filters.saved ||
      filters.area)
      ? list
          .filter((c) => hasRoadPlayer(c) && !sessions.some((s) => s.camera === c))
          .slice(0, small ? 2 : 4)
      : [];
  const canGroup = !arranging && !onlyPinned && setupChoices.length > 1;
  const beginGroup = () => {
    setPaused(false);
    setSessions((old) => [
      ...old,
      ...setupChoices.map((camera) => ({ camera, pinned: false, group: true })),
    ]);
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(".setup-guide h2")?.focus({ preventScroll: true }),
    );
  };
  const finishGroup = (keep: boolean) => {
    setSessions((old) =>
      keep
        ? old.map((s) => (s.group ? { camera: s.camera, pinned: true } : s))
        : old.filter((s) => !s.group),
    );
    setPinsOnly(keep);
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>(keep ? ".road-monitor:not([hidden]) .open-tile" : ".start-group")
        ?.focus({ preventScroll: true }),
    );
  };
  useEffect(() => {
    if (!arranging) return;
    const cancel = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("dialog:modal")) return;
      e.preventDefault();
      setSessions((old) => old.filter((s) => !s.group));
    };
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, [arranging]);
  const roads: RoadControls = {
    sessions,
    focus,
    change: setFocus,
    details: (camera) => {
      setFocus(null);
      show(camera);
    },
    open: (camera) => {
      if (selection || filters.view === "map") {
        const next: Filters = { ...(list.includes(camera) ? filters : initialFilters), view: "wall" };
        setSelection(null);
        setFilters(next);
        setPin(null);
        history.replaceState(null, "", makeUrl(next));
      }
      setPaused(false);
      const existing = sessions.some((s) => s.camera === camera);
      if (!existing) {
        setPinsOnly(false);
        setSessions((old) => [...old, { camera, pinned: false }]);
      }
      setFocus({ id: camera.id, mode: existing ? "large" : "setup" });
    },
    pin: (camera) => {
      setSessions((old) => old.map((s) => (s.camera === camera ? { camera, pinned: true } : s)));
      setFocus(null);
      requestAnimationFrame(() => {
        const tile = document.querySelector<HTMLButtonElement>(
          `[data-camera="${camera.id}"] .open-tile`,
        );
        tile?.focus({ preventScroll: true });
        if (tile && tile.getBoundingClientRect().bottom > innerHeight)
          tile.scrollIntoView({ block: "center" });
        else window.scrollTo({ top: 0 });
      });
    },
    stop: (camera) => {
      setSessions((old) => old.filter((s) => s.camera !== camera));
      if (pinned.length <= 1) setPinsOnly(false);
      setFocus(null);
    },
  };
  function locate() {
    if (!selection) return;
    const next: Filters = { ...(list.includes(selection) ? filters : initialFilters), view: "map" };
    setFilters(next);
    setPin(selection);
    setPinsOnly(false);
    setSelection(null);
    history.replaceState(null, "", makeUrl(next, null, selection.id));
    window.scrollTo({ top: 0 });
  }
  const toggle = useCallback(
    (c: Camera) => {
      const updated = new Set(stars);
      if (updated.has(c.id)) updated.delete(c.id);
      else updated.add(c.id);
      saveStars([...updated]);
    },
    [stars, saveStars],
  );
  const reset = () =>
    change({
      ...initialFilters,
      selection: undefined,
      view: filters.view,
      saved: filters.saved && stars.size > 0,
    });
  const noFavorites = filters.saved && stars.size === 0;
  const active = visible && !selection && !about && !focus;
  useEffect(() => {
    if (!selection || !peek) return;
    const timer = setTimeout(() => keepWall(false), 30000);
    return () => clearTimeout(timer);
  }, [selection, peek]);
  const share = () => {
    const current = arranging
      ? group.map((s) => s.camera)
      : onlyPinned
        ? pinned.map((s) => s.camera)
        : list;
    const ids = current.map((c) => c.id);
    const inView = new Set(
      [
        ...document.querySelectorAll<HTMLElement>(
          ".camera-grid:not([hidden]) .tile[data-camera]:not([hidden])",
        ),
      ].flatMap((tile) => {
        const b = tile.getBoundingClientRect();
        const h = Math.min(innerHeight, b.bottom) - Math.max(b.top, 0);
        return b.height > 0 && h >= b.height * 0.5 && tile.dataset.camera ? [tile.dataset.camera] : [];
      }),
    );
    setLinks(
      shareOptions(
        onlyPinned || arranging ? { ...initialFilters, selection: ids } : filters,
        onlyPinned ? "Fit wall" : density,
        ids,
        ids.filter((id) => inView.has(id)),
        pin?.id,
      ),
    );
  };
  const town =
    !!trafficWall.selection && filters.selection?.join(",") === trafficWall.selection.join(",");
  const modified =
    !!filters.selection ||
    !!filters.area ||
    filters.kind !== initialFilters.kind ||
    filters.order !== initialFilters.order;
  return (
    <main
      data-playback={engine}
      className={"app" + (full.active ? " theater" : "")}
      data-density={density.toLowerCase()}
    >
      <h1 className="sr-only">Asheville, North Carolina live cameras</h1>
      <Header f={filters} change={change} savedCount={stars.size} />
      <Tools
        engine={engine}
        count={arranging ? group.length : onlyPinned ? pinned.length : list.length}
        f={filters}
        change={change}
        density={density}
        onDensity={(layout) => {
          saveDensity(layout);
          change({ layout });
        }}
        input={input}
        fullscreen={full.active}
        onFull={full.toggle}
        paused={paused}
        hasPins={pinned.length > 0}
        onPause={() => {
          if (!paused) endRoads();
          setPaused(!paused);
        }}
        autoplay={enabled}
        playback={playback}
        automaticLimit={automaticLimit}
        onPlayback={setPlayback}
        onAutoplay={() => {
          saveAutoplay(!enabled);
          setOverride(true);
        }}
        onAbout={() => setAbout(true)}
        onShare={share}
      />
      {arranging && (
        <section className="setup-guide" aria-label="DriveNC group setup">
          <div>
            <h2 tabIndex={-1}>
              Set up {group.length} DriveNC {group.length === 1 ? "camera" : "cameras"}
            </h2>
            <p>
              On each map, select the center camera, then <strong>Show Video</strong>.
            </p>
          </div>
          <div className="setup-actions">
            <button className="action" onClick={() => finishGroup(false)}>
              Cancel
            </button>
            <button className="action primary" onClick={() => finishGroup(true)}>
              <PanelsTopLeft size={16} />
              Show on wall
            </button>
          </div>
        </section>
      )}
      {!arranging &&
        (canGroup ||
          modified ||
          pinned.length > 0 ||
          (paused && filters.view === "wall") ||
          (filters.saved && filters.view === "map")) && (
          <div className="applied">
            {canGroup && (
              <button
                className="start-group"
                onClick={beginGroup}
                title="Set up several DriveNC cameras at once"
              >
                <PanelsTopLeft />
                Set up {pinned.length ? "next " : ""}
                {setupChoices.length} videos
              </button>
            )}
            {pinned.length > 0 && (
              <>
                <button
                  aria-pressed={onlyPinned}
                  onClick={() => {
                    if (filters.view === "map") change({ view: "wall" });
                    setPinsOnly(!onlyPinned);
                    window.scrollTo({ top: 0 });
                  }}
                >
                  <Pin /> {onlyPinned ? "Back to results" : `Show pinned · ${pinned.length}`}
                </button>
                <button onClick={endRoads} title="Stop all pinned DriveNC players">
                  Stop DriveNC <X />
                </button>
              </>
            )}
            {paused && filters.view === "wall" && (
              <button onClick={() => setPaused(false)}>
                Updates paused · Resume <X />
              </button>
            )}
            {filters.kind !== initialFilters.kind && (
              <button onClick={() => change({ kind: initialFilters.kind })}>
                {filters.kind}
                <X />
              </button>
            )}
            {filters.selection && (
              <button
                title="Show the full directory"
                onClick={() => change({ selection: undefined, ...(town ? { layout: null } : {}) })}
              >
                {town ? "Asheville traffic" : "Selected cameras · " + filters.selection.length} <X />
              </button>
            )}
            {filters.selection &&
              engine === "web" &&
              filters.view === "wall" &&
              !paused &&
              list.some(hasRoadPlayer) &&
              (enabled ? (
                <TrafficCount />
              ) : (
                <button
                  onClick={() => {
                    saveAutoplay(true);
                    setOverride(true);
                  }}
                >
                  Start videos
                </button>
              ))}
            {filters.area && (
              <button onClick={() => change({ area: null })} title="Clear map area">
                Map area <X />
              </button>
            )}
            {filters.order !== initialFilters.order && (
              <button onClick={() => change({ order: initialFilters.order })}>
                {filters.order}
                <X />
              </button>
            )}
            {filters.saved && filters.view === "map" && (
              <button onClick={() => change({ saved: false })}>
                Favorites <X />
              </button>
            )}
          </div>
        )}
      <div className="sr-only" role="status">
        {onlyPinned ? pinned.length : list.length} cameras
      </div>
      {list.length === 0 && !onlyPinned ? (
        <div className="empty">
          {noFavorites ? <Star /> : <SearchX />}
          <h2>{noFavorites ? "No favorites yet" : "No matching cameras"}</h2>
          <p>{noFavorites ? "Star a camera to save it here." : "Try another place or road."}</p>
          <button className="action primary" onClick={reset}>
            {noFavorites ? "Explore cameras" : "Clear filters"}
          </button>
        </div>
      ) : filters.view === "map" ? (
        <CameraMap
          list={list}
          pin={pin && list.includes(pin) ? pin : null}
          select={selectPin}
          stars={stars}
          active={active}
          onOpen={show}
          onStar={toggle}
          onArea={(area) => change({ area, view: "wall" })}
        />
      ) : null}
      <Wall
        hold={visible && !!selection && peek && !about && !focus}
        engine={engine}
        roads={roads}
        hidden={filters.view !== "wall" || (!onlyPinned && list.length === 0)}
        fit={!arranging && (density === "Fit wall" || onlyPinned)}
        list={arranging ? group.map((s) => s.camera) : onlyPinned ? pinned.map((s) => s.camera) : list}
        active={active}
        running={!paused}
        stars={stars}
        onOpen={show}
        onStar={toggle}
        limit={enabled ? limit : 0}
      />
      <footer>
        <span>Asheville, NC · Eastern time</span>
        <button onClick={() => setAbout(true)}>
          <Info size={15} />
          About the feeds
        </button>
      </footer>
      {up && (
        <button
          className="tool to-top"
          aria-label="Back to top"
          onClick={() => window.scrollTo({ top: 0 })}
        >
          <ChevronUp />
        </button>
      )}
      {selection && (
        <Viewer
          engine={engine}
          c={selection}
          list={list}
          onMap={locate}
          onRoad={roads.open}
          onClose={close}
          onSelect={show}
          starred={stars.has(selection.id)}
          onStar={toggle}
        />
      )}
      {links && <Share options={links} onClose={() => setLinks(null)} />}
      {about && <About engine={engine} onClose={() => setAbout(false)} />}
    </main>
  );
}
