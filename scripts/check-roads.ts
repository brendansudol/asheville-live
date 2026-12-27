import { roads } from "../src/data/roads";
import { miles, type Position } from "../src/lib/model";

// Read the same public listing as DriveNC's Cameras page. Keep this manual and
// separate from the app. A directory change needs review before publication.
interface Listing {
  id: number;
  visible: boolean;
  location: string;
  latLng?: { geography?: { wellKnownText?: string } };
  images: { id: number; disabled: boolean; blocked: boolean }[];
}

interface Site {
  code: string;
  coords: Position;
  multiView: boolean;
}
const pageSize = 100;
const radius = 42;

async function page(start: number) {
  const query = {
    // The default order contains ties. Sorting by unique public site ID
    // keeps county and roadway ties from straddling multiple pages.
    columns: ["sortOrder", "county", "roadway", "id"].map((name) => ({ name, s: true })),
    order: [{ column: 3, dir: "asc" }],
    start,
    length: pageSize,
    search: { value: "" },
  };
  const url = new URL("https://drivenc.gov/List/GetData/Cameras");
  url.searchParams.set("query", JSON.stringify(query));
  url.searchParams.set("lang", "en");
  const response = await fetch(url, {
    signal: AbortSignal.timeout(25000),
    headers: { Accept: "application/json", "User-Agent": "Asheville Live directory review/1.0" },
  });
  if (!response.ok) throw new Error("Directory request failed with HTTP " + response.status);
  const data: { recordsFiltered: number; data: Listing[] } = await response.json();
  if (
    !Array.isArray(data.data) ||
    !Number.isInteger(data.recordsFiltered) ||
    data.recordsFiltered < 1 ||
    data.recordsFiltered > 10000
  ) {
    throw new Error(
      "Unexpected directory format. Inspect the publisher's camera list before continuing.",
    );
  }
  return data;
}

function candidate(row: Listing): Site | null {
  const point = row.latLng?.geography?.wellKnownText?.match(/^POINT\s*\((-?[\d.]+)\s+(-?[\d.]+)\)$/i);
  if (!row.visible || !point) return null;
  const coords: Position = [Number(point[2]), Number(point[1])];
  if (!coords.every(Number.isFinite) || miles(coords) > radius) return null;
  if (!row.images.some((view) => !view.blocked && !view.disabled)) return null;
  return {
    code: row.location.trim(),
    coords,
    multiView: row.images.length !== 1 || row.id !== row.images[0].id,
  };
}

async function main() {
  if (!roads.length) throw new Error("Configure DriveNC cameras before running a live directory check.");
  const rows = new Map<number, Listing>();
  let expected = 0;
  for (let start = 0; start === 0 || start < expected; start += pageSize) {
    const result = await page(start);
    if (start > 0 && expected !== result.recordsFiltered)
      throw new Error("The directory changed during the scan. Try again later.");
    expected = result.recordsFiltered;
    for (const row of result.data) rows.set(row.id, row);
  }
  if (rows.size !== expected) throw new Error("Incomplete listing. No comparison made.");
  const current = new Map<number, Site>();
  for (const row of rows.values()) {
    const site = candidate(row);
    if (site) current.set(row.id, site);
  }
  if (!current.size) throw new Error("No regional cameras found. Check the format of the DriveNC list.");
  let differences = 0;
  for (const [id, name, , lat, lng, code] of roads) {
    const site = current.get(id);
    if (!site) {
      console.log("MISSING OR DISABLED", id, name);
      differences++;
    } else if (site.multiView || site.code !== code || miles(site.coords, [lat, lng]) > 0.005) {
      console.log("REVIEW", id, name, site);
      differences++;
    }
    current.delete(id);
  }
  for (const [id, site] of current) {
    console.log("NEW", id, site);
    differences++;
  }
  console.log(
    `Compared ${roads.length} saved cameras with ${rows.size} DriveNC listings. ${differences} differences within ${radius} miles. No files changed.`,
  );
  if (differences) process.exitCode = 1;
}
main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Unable to read DriveNC");
  process.exitCode = 2;
});
