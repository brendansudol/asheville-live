import { activeWall } from "@/data/runtime";
export const dynamic = "force-dynamic";

export function GET() {
  const features = activeWall().cameras.map((c) => ({
    type: "Feature",
    id: c.id,
    geometry: { type: "Point", coordinates: [c.coords[1], c.coords[0]] },
    properties: {
      sample: c.sample,
      name: c.name,
      area: c.area,
      category: c.category,
      provider: c.provider,
      source: c.source,
      locationPrecision: c.precision,
      description: c.description,
      mode: c.feed.kind,
      playback:
        c.feed.kind === "player"
          ? "inline"
          : c.feed.kind === "external"
            ? c.feed.localVideo
              ? "local-player"
              : "publisher"
            : c.feed.driveNC
              ? process.env.NEXT_PUBLIC_ROAD_WALL === "1"
                ? "drivenc-web"
                : process.env.NEXT_PUBLIC_HOSTED === "1"
                  ? "drivenc-manual"
                  : "drivenc-local-or-widget"
              : "image",
      roadCode: c.feed.kind === "snapshot" ? c.feed.driveNC?.code : undefined,
      refreshSeconds: c.feed.kind === "external" ? null : c.feed.refresh,
      path: "/?camera=" + c.id,
    },
  }));
  return Response.json(
    { type: "FeatureCollection", features },
    {
      headers: {
        "Content-Type": "application/geo+json",
        "Cache-Control": "private, no-store",
        "Content-Disposition": 'attachment; filename="asheville-cameras.geojson"',
      },
    },
  );
}
