import { useCatalog } from "@/components/Catalog";
import { useEffect, useRef, useState, type RefObject } from "react";
import {
  Aperture,
  ArrowDownAZ,
  Building2,
  CarFront,
  Check,
  ChevronDown,
  Grid2X2,
  Grid3X3,
  Scan,
  Info,
  LayoutGrid,
  Map,
  Maximize,
  Minimize,
  Mountain,
  Pause,
  Play,
  Radio,
  Search,
  Settings2,
  Share2,
  Star,
  Waves,
  X,
} from "lucide-react";
import { LockWall } from "./FamilySession";
import { categories, type PlaybackMode } from "@/lib/model";
import {
  initialFilters,
  orders,
  sizes,
  type Filters,
  type Density,
  type PlaybackLimit,
} from "@/lib/directory";
import { LocalInfo, Wordmark } from "./Brand";

export const categoryIcon = { City: Building2, Traffic: CarFront, Water: Waves, Mountains: Mountain };
type Change = (changes: Partial<Filters>) => void;
export function Header({ f, change, savedCount }: { f: Filters; change: Change; savedCount: number }) {
  return (
    <header className="topbar">
      <Wordmark home={() => change({ ...initialFilters, selection: undefined })} />
      <nav className="modes" aria-label="Camera views">
        <button
          aria-pressed={f.view === "wall" && !f.saved}
          onClick={() => change({ view: "wall", saved: false })}
        >
          <LayoutGrid />
          Camera wall
        </button>
        <button aria-pressed={f.view === "map"} onClick={() => change({ view: "map" })}>
          <Map />
          Map
        </button>
        <button
          aria-pressed={f.saved && f.view === "wall"}
          onClick={() =>
            change({
              view: "wall",
              selection: undefined,
              saved: f.view === "map" || !f.saved,
              category: "All",
              kind: "All types",
              search: "",
              area: null,
            })
          }
        >
          <Star />
          Favorites{savedCount > 0 && <span className="count">{savedCount}</span>}
        </button>
      </nav>
      <LocalInfo />
    </header>
  );
}

function Choices<T extends string>({
  label,
  options,
  selected,
  onSelect,
}: {
  label: string;
  options: readonly T[];
  selected: T;
  onSelect: (item: T) => void;
}) {
  return (
    <div role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option} aria-pressed={selected === option} onClick={() => onSelect(option)}>
          {option}
          {selected === option && <Check size={16} />}
        </button>
      ))}
    </div>
  );
}
export function Tools({
  engine,
  count,
  f,
  change,
  density,
  onDensity,
  input,
  fullscreen,
  onFull,
  paused,
  hasPins,
  onPause,
  autoplay,
  onAutoplay,
  playback,
  automaticLimit,
  onPlayback,
  onAbout,
  onShare,
}: {
  engine: PlaybackMode;
  count: number;
  f: Filters;
  change: Change;
  density: Density;
  onDensity: (v: Density) => void;
  input: RefObject<HTMLInputElement | null>;
  fullscreen: boolean;
  onFull: () => void;
  paused: boolean;
  hasPins: boolean;
  onPause: () => void;
  autoplay: boolean;
  onAutoplay: () => void;
  playback: PlaybackLimit;
  automaticLimit: number;
  onPlayback: (v: PlaybackLimit) => void;
  onAbout: () => void;
  onShare: () => void;
}) {
  const { feedOptions } = useCatalog();
  const [menu, setMenu] = useState<"options" | "density" | null>(null);
  const controls = useRef<HTMLDivElement>(null);
  const categoriesRef = useRef<HTMLDivElement>(null);
  const DensityIcon =
    density === "Fit wall"
      ? Scan
      : density === "Large"
        ? Grid2X2
        : density === "Standard"
          ? LayoutGrid
          : Grid3X3;
  useEffect(() => {
    if (!menu) return;
    const outside = (e: Event) => {
      if (!controls.current?.contains(e.target as Node)) setMenu(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenu(null);
        controls.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", key);
    };
  }, [menu]);
  useEffect(() => {
    const group = categoriesRef.current;
    const selected = group?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (group && selected)
      group.scrollTo({ left: selected.offsetLeft + selected.offsetWidth / 2 - group.clientWidth / 2 });
  }, [f.category]);
  return (
    <section className="toolbar" aria-label="Camera controls">
      <div ref={categoriesRef} className="categories" role="group" aria-label="Category">
        <button
          className="chip"
          aria-pressed={f.category === "All"}
          onClick={() => change({ category: "All" })}
        >
          {f.saved ? (
            "Favorites"
          ) : (
            <span>
              All<span className="chip-name"> cameras</span>
            </span>
          )}
          {f.category === "All" && <span className="count">{count}</span>}
        </button>
        {categories.map((category) => {
          const Icon = categoryIcon[category];
          return (
            <button
              key={category}
              aria-pressed={f.category === category}
              className="chip"
              onClick={() => change({ category: f.category === category ? "All" : category })}
            >
              <Icon />
              {category}
              {f.category === category && <span className="count">{count}</span>}
            </button>
          );
        })}
      </div>
      <div className="tools">
        <div className="search">
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search cameras"
            placeholder="Search cameras"
            maxLength={100}
            ref={input}
            value={f.search}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                change({ search: "" });
                e.currentTarget.blur();
              }
            }}
            onChange={(e) => change({ search: e.currentTarget.value })}
          />
          {f.search ? (
            <button
              aria-label="Clear search"
              onClick={() => {
                change({ search: "" });
                input.current?.focus();
              }}
            >
              <X size={15} />
            </button>
          ) : (
            <kbd>/</kbd>
          )}
        </div>
        <div ref={controls} className="control-group">
          <button
            aria-label="Filter and sort"
            title="Filter and sort"
            className={"tool" + (f.kind !== "All types" || f.order !== "Featured" ? " changed" : "")}
            aria-expanded={menu === "options"}
            onClick={() => setMenu(menu === "options" ? null : "options")}
          >
            <Settings2 />
          </button>
          {menu === "options" && (
            <div className="popover filter-menu">
              <h3>
                <Radio size={14} />
                Feed type
              </h3>
              <Choices
                label="Feed type"
                options={feedOptions}
                selected={f.kind}
                onSelect={(kind) => {
                  change({ kind });
                  setMenu(null);
                }}
              />
              <h3>
                <ArrowDownAZ size={14} />
                Sort by
              </h3>
              <Choices
                label="Sort by"
                options={orders}
                selected={f.order}
                onSelect={(order) => {
                  change({ order });
                  setMenu(null);
                }}
              />
              <button
                className="switch-row"
                onClick={() => {
                  setMenu(null);
                  onAbout();
                }}
              >
                About the feeds
                <Info size={15} />
              </button>
              <LockWall />
            </div>
          )}
          {f.view === "wall" && (
            <>
              <button
                title="Wall layout"
                aria-label="Wall layout"
                className="tool density"
                aria-expanded={menu === "density"}
                onClick={() => setMenu(menu === "density" ? null : "density")}
              >
                <DensityIcon />
                <ChevronDown size={13} />
              </button>
              {menu === "density" && (
                <div className="popover density-menu">
                  <h3>
                    <Aperture size={14} />
                    Tile size
                  </h3>
                  <Choices
                    label="Tile size"
                    options={sizes}
                    selected={density}
                    onSelect={(size) => {
                      onDensity(size);
                      setMenu(null);
                      window.scrollTo({ top: 0 });
                    }}
                  />
                  <button
                    className="switch-row"
                    role="switch"
                    aria-checked={autoplay}
                    onClick={onAutoplay}
                  >
                    Autoplay video
                    <span className="switch" />
                  </button>
                  {autoplay && (
                    <div className="play-limits" role="group" aria-label="Simultaneous videos">
                      {(["One", "Auto", "All"] as const).map((value) => (
                        <button
                          key={value}
                          aria-pressed={value === playback}
                          onClick={() => onPlayback(value)}
                        >
                          {value === "Auto" ? "Auto · " + automaticLimit : value}
                        </button>
                      ))}
                    </div>
                  )}
                  <p>
                    {!autoplay
                      ? "Open a camera to play video."
                      : playback === "All"
                        ? "Visible videos start muted."
                        : playback === "One"
                          ? "One video plays at a time."
                          : "Up to " + automaticLimit + " videos play at once."}
                  </p>
                  {feedOptions.includes("DriveNC players") && (
                    <div className="video-mode" data-engine={engine}>
                      <Radio size={15} />
                      <div>
                        <strong>
                          DriveNC ·{" "}
                          {engine === "web"
                            ? autoplay
                              ? "Automatic"
                              : "Previews"
                            : engine === "tab"
                              ? "This window"
                              : engine === "helper"
                                ? "Local helper"
                                : "Manual"}
                        </strong>
                        <span>
                          {engine === "web"
                            ? autoplay
                              ? "Up to eight traffic feeds. Open a camera to give it priority."
                              : "Turn on autoplay for live traffic."
                            : engine === "tab"
                              ? "Each tile uses the DriveNC player."
                              : engine === "helper"
                                ? "A separate browser plays traffic video."
                                : "Select Traffic, then Video on a camera."}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
        {f.view === "wall" && (
          <button
            className={"tool wall-pause" + (paused ? " paused" : "")}
            title={
              paused
                ? "Resume updates"
                : hasPins
                  ? "Pause updates and stop DriveNC players"
                  : "Pause updates"
            }
            aria-label={paused ? "Resume updates" : "Pause updates"}
            onClick={onPause}
          >
            {paused ? <Play /> : <Pause />}
          </button>
        )}
        <button
          className="tool share-tool"
          aria-label="Share view"
          title="Share view"
          aria-haspopup="dialog"
          onClick={onShare}
        >
          <Share2 />
        </button>
        <button
          title={fullscreen ? "Exit fullscreen" : "Fullscreen"}
          aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
          className="tool full-tool"
          onClick={onFull}
        >
          {fullscreen ? <Minimize /> : <Maximize />}
        </button>
      </div>
    </section>
  );
}
