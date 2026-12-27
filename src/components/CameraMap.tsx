"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import Supercluster from "supercluster";
import {
  ArrowUpRight,
  ChevronRight,
  Focus,
  Layers,
  LayoutGrid,
  MapPin,
  Minus,
  Plus,
  X,
} from "lucide-react";
import type { MapArea } from "@/lib/directory";
import type { Camera } from "@/lib/model";
import { useCatalog } from "@/components/Catalog";
import { PlayerCredit } from "./LocalVideo";
import { Favorite, Frame, useFrame } from "./CameraTile";
import { useOnScreen } from "./hooks";

interface Props {
  list: Camera[];
  pin: Camera | null;
  select: (c: Camera | null) => void;
  stars: ReadonlySet<string>;
  onStar: (c: Camera) => void;
  onOpen: (c: Camera) => void;
  active: boolean;
  onArea: (area: MapArea) => void;
}

function ListRow({
  c,
  selected,
  onSelect,
  active,
}: {
  c: Camera;
  selected: boolean;
  onSelect: () => void;
  active: boolean;
}) {
  const [ref, shown] = useOnScreen<HTMLButtonElement>();
  const { frame, status } = useFrame(c, shown && active, { size: "thumb" });
  return (
    <button ref={ref} aria-pressed={selected} className="map-row" onClick={onSelect}>
      <span className="mini">
        <Frame c={c} frame={frame} status={status} />
      </span>
      <span className="map-copy">
        <strong>{c.name}</strong>
        <span>
          {c.area}
          {c.feed.kind === "player" && c.feed.partner ? " · " + c.provider : ""}
        </span>
      </span>
      <ChevronRight size={16} />
    </button>
  );
}

function Selected({
  c,
  open,
  close,
  starred,
  onStar,
  active,
}: {
  c: Camera;
  open: () => void;
  close: () => void;
  starred: boolean;
  onStar: Props["onStar"];
  active: boolean;
}) {
  const { frame, status } = useFrame(c, active);
  return (
    <div className="map-card">
      <div className="map-preview">
        <button aria-label={"View " + c.name} onClick={open}>
          <Frame c={c} frame={frame} status={status} />
        </button>
        <button className="icon-btn close-pin" aria-label="Dismiss pin" onClick={close}>
          <X size={17} />
        </button>
      </div>
      <div className="card-copy">
        <div className="map-copy">
          <strong>{c.name}</strong>
          <span>{c.area}</span>
          <PlayerCredit c={c} />
        </div>
        <Favorite c={c} starred={starred} onStar={onStar} />
        <div className="pin-actions">
          <span>
            <MapPin size={13} />
            {c.precision === "site"
              ? "Camera site"
              : c.precision === "area"
                ? "Area only"
                : "Approx. location"}
          </span>
          <button className="action primary" onClick={open}>
            Open <ArrowUpRight />
          </button>
        </div>
      </div>
    </div>
  );
}

type PinData = { id: string };
const svg =
  '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="13" height="12" rx="2"/><path d="M15 10 22 6V18L15 14Z"/></svg>';
const position = (c: Camera): L.LatLngTuple => [...c.coords];

function feature(c: Camera): Supercluster.PointFeature<PinData> {
  return {
    type: "Feature",
    properties: { id: c.id },
    geometry: { type: "Point", coordinates: [c.coords[1], c.coords[0]] },
  };
}

export default function CameraMap({ list, pin, select, stars, onStar, onOpen, active, onArea }: Props) {
  const { byId } = useCatalog();
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const lastList = useRef<Camera[] | null>(null);
  const [bounds, updateBounds] = useState<L.LatLngBounds>();
  const [light, setLight] = useState(false);
  const [missing, setMissing] = useState(false);
  const index = useMemo(
    () =>
      new Supercluster<PinData>({ radius: 85, maxZoom: 17, minPoints: 2 }).load(
        list.filter((c) => c !== pin).map(feature),
      ),
    [list, pin],
  );
  const fit = useCallback(() => {
    const map = mapRef.current;
    if (!map || !list.length) return;
    map.fitBounds(L.latLngBounds(list.map(position)), {
      padding: [42, 42],
      maxZoom: 14,
      animate: false,
    });
    updateBounds(map.getBounds());
  }, [list]);

  useEffect(() => {
    if (!ref.current) return;
    const map = L.map(ref.current, {
      zoomControl: false,
      minZoom: 7,
      maxZoom: 18,
      maxBounds: [
        [33.9, -84.6],
        [37.2, -80.5],
      ],
      maxBoundsViscosity: 0.95,
      zoomSnap: 1,
      attributionControl: true,
    });
    mapRef.current = map;
    map.attributionControl.setPrefix(false);
    const refresh = () => updateBounds(map.getBounds());
    map.on("moveend", refresh);
    const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 18,
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>',
      keepBuffer: 1,
      updateWhenIdle: true,
    });
    tiles.on("tileerror", () => setMissing(true));
    tiles.on("tileload", () => setMissing(false));
    tiles.addTo(map);
    const resize = new ResizeObserver(() => map.invalidateSize());
    resize.observe(ref.current);
    return () => {
      resize.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const markers = L.layerGroup().addTo(map);
    const render = () => {
      markers.clearLayers();
      const z = map.getZoom();
      if (!z) return;
      const points = index.getClusters([-85, 33, -80, 38], z);
      // Keep a selected site visible even when several cameras share an overlook.
      if (pin) points.push(feature(pin));
      for (const point of points) {
        const [lng, lat] = point.geometry.coordinates;
        const p = point.properties;
        const cluster = "cluster" in p;
        const cam = cluster ? null : byId.get(p.id)!;
        const label = cluster ? p.point_count + " cameras · zoom in" : cam!.name + " · " + cam!.area;
        const size = cluster ? 42 : 34;
        const cls = cluster
          ? "cluster-pin"
          : "single-pin" +
            (pin === cam ? " picked" : "") +
            (cam?.feed.kind === "external" ? " host-pin" : "");
        const mark = L.marker([lat, lng], {
          icon: L.divIcon({
            html: cluster ? String(p.point_count) : svg,
            iconSize: [size, size],
            className: "marker " + cls,
          }),
          riseOnHover: true,
          alt: label,
          zIndexOffset: pin && cam === pin ? 500 : 0,
        });
        const tooltip = document.createElement("span");
        tooltip.textContent = label;
        mark.bindTooltip(tooltip, { direction: "top", offset: [0, -18] });
        mark.on("click", () => {
          if (cluster) {
            select(null);
            map.setView([lat, lng], Math.min(18, index.getClusterExpansionZoom(p.cluster_id)), {
              animate: false,
            });
          } else select(cam);
        });
        // On a direct link Leaflet builds the first layer before it knows the zoom.
        // Set the accessible name when the marker's DOM node actually exists.
        mark.on("add", () => mark.getElement()?.setAttribute("aria-label", label));
        mark.addTo(markers);
      }
    };
    map.on("zoomend", render);
    render();
    return () => {
      map.off("zoomend", render);
      markers.remove();
    };
  }, [byId, pin, index, select]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const listChanged = lastList.current !== list;
    lastList.current = list;
    if (pin) {
      const zoom = pin.precision === "area" ? 12 : Math.max(15, map.getZoom() || 0);
      const target = map.project(position(pin), zoom);
      if (map.getSize().y < 610) target.y += 70;
      map.setView(map.unproject(target, zoom), zoom, { animate: false });
      updateBounds(map.getBounds());
    } else if (listChanged || !map.getZoom()) fit();
  }, [pin, list, fit]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !pin) return;
    const dismiss = () => select(null);
    map.on("click", dismiss);
    return () => {
      map.off("click", dismiss);
    };
  }, [pin, select]);
  const inView = list.filter((c) => !bounds || bounds.contains(position(c)));
  return (
    <section className="map-layout" aria-label="Camera map">
      <div className={"map-wrap" + (light ? " streets" : "")}>
        <div
          className="map-canvas"
          ref={ref}
          role="region"
          aria-label="Interactive map of Asheville area cameras"
        />
        <div className="map-controls">
          <button
            className="tool"
            title="Zoom in"
            aria-label="Zoom in"
            onClick={() => mapRef.current?.zoomIn()}
          >
            <Plus />
          </button>
          <button
            className="tool"
            title="Zoom out"
            aria-label="Zoom out"
            onClick={() => mapRef.current?.zoomOut()}
          >
            <Minus />
          </button>
          <button
            className="tool"
            title="Fit results"
            aria-label="Fit results"
            onClick={() => {
              select(null);
              fit();
            }}
          >
            <Focus />
          </button>
          <button
            className="tool"
            title="Switch map theme"
            aria-label="Switch map theme"
            onClick={() => setLight(!light)}
          >
            <Layers />
          </button>
        </div>
        {missing && (
          <p className="map-error">Some map details are unavailable. Camera pins still work.</p>
        )}
        {pin && (
          <Selected
            key={pin.id}
            c={pin}
            active={active}
            starred={stars.has(pin.id)}
            onStar={onStar}
            open={() => onOpen(pin)}
            close={() => select(null)}
          />
        )}
      </div>
      <div className="map-directory">
        <div className="map-heading">
          <strong>In this area</strong>
          <span className="count">{inView.length}</span>
          {bounds && inView.length > 0 && inView.length < list.length && (
            <button
              title="View area on wall"
              aria-label="View area on wall"
              onClick={() =>
                onArea([bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()])
              }
            >
              <LayoutGrid size={13} />
              Wall
            </button>
          )}
          <button
            onClick={() => {
              select(null);
              fit();
            }}
          >
            Show all
          </button>
        </div>
        <div className="map-results" key={pin?.id}>
          {!inView.length && <p>Pan or zoom out to find cameras.</p>}
          {inView.map((c) => (
            <ListRow
              c={c}
              key={c.id}
              active={active}
              selected={pin === c}
              onSelect={() => {
                if (pin === c) onOpen(c);
                else select(c);
              }}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
