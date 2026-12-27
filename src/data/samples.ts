import type { Camera, Category, Position } from "../lib/model";

// Fictional views with illustrative locations.
const scenes: [string, string, string, Category, Position, boolean][] = [
  ["ridge-dawn", "Morning on the ridge", "Blue Ridge", "Mountains", [35.64, -82.49], true],
  ["market", "Market Square", "Central Asheville", "City", [35.598, -82.55], true],
  ["bend", "The river bend", "River district", "Water", [35.58, -82.565], true],
  ["viaduct", "High bridge", "West approach", "Traffic", [35.59, -82.59], true],
  ["winter", "Snow line", "North range", "Mountains", [35.75, -82.54], false],
  ["uptown", "Uptown rooftops", "North Asheville", "City", [35.62, -82.56], true],
  ["lakeside", "Quiet water", "East valley", "Water", [35.61, -82.44], false],
  ["junction", "Valley road", "East approach", "Traffic", [35.59, -82.51], true],
  ["skyline", "City at dusk", "East Asheville", "City", [35.6, -82.53], true],
  ["lookout", "Hillside lookout", "West ridge", "Mountains", [35.65, -82.68], false],
  ["crossing", "South crossing", "South approach", "Traffic", [35.52, -82.54], true],
  ["rapids", "Cascade trail", "South valley", "Water", [35.48, -82.61], true],
  ["switchback", "The switchback", "North approach", "Traffic", [35.66, -82.57], true],
  ["spruce", "Spruce forest", "High country", "Mountains", [35.72, -82.46], true],
  ["terrace", "Sunset terrace", "West Asheville", "City", [35.57, -82.6], false],
  ["reservoir", "Mountain lake", "East ridge", "Water", [35.675, -82.4], true],
];

export const samples: Camera[] = scenes.map(([id, name, area, category, coords, motion]) => {
  const frame = "/api/frame?id=" + id;
  return {
    id,
    name,
    area,
    category,
    coords,
    precision: "area",
    provider: "Asheville Live illustrations",
    source: frame + "&size=full",
    sample: true,
    description: "An illustration of " + area + ". The pin marks an example area.",
    feed: motion
      ? {
          kind: "player",
          format: "illustration",
          player: frame + "&motion=1",
          frame,
          refresh: 120,
          wall: true,
        }
      : { kind: "snapshot", frame, refresh: 120 },
  };
});
