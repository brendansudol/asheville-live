import { activeWall } from "@/data/runtime";
export const dynamic = "force-dynamic";
const station = "https://api.weather.gov/stations/KAVL/observations/latest";
export async function GET() {
  if (!activeWall().weather) return new Response(null, { status: 404 });
  try {
    const response = await fetch(station, {
      headers: { Accept: "application/geo+json", "User-Agent": "Ridgeline/1.0 Asheville camera wall" },
      signal: AbortSignal.timeout(5000),
      next: { revalidate: 600 },
    });
    if (!response.ok) throw new Error();
    const { properties: p } = await response.json();
    const c = p.temperature?.value;
    if (
      !Number.isFinite(c) ||
      !Number.isFinite(Date.parse(p.timestamp)) ||
      Date.now() - Date.parse(p.timestamp) > 10800000
    )
      throw new Error();
    return Response.json(
      {
        temp: Math.round(c * 1.8 + 32),
        summary: p.textDescription || "Asheville",
        at: p.timestamp,
        night: p.icon?.includes("/night/"),
      },
      { headers: { "Cache-Control": "public, max-age=300, s-maxage=600, stale-while-revalidate=300" } },
    );
  } catch {
    return Response.json(null, { headers: { "Cache-Control": "public, max-age=60" } });
  }
}
