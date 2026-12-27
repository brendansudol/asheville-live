import { activeWall } from "@/data/runtime";
import { biltmorePlayer } from "@/lib/biltmore";

export const dynamic = "force-dynamic";
// The endpoint probes only EarthCam's published Biltmore playlist. The browser
// plays media from the provider. Never sign, change or log playback links.
export async function GET() {
  const { cameras, livePage } = activeWall();
  const camera = cameras.find((c) => c.id === livePage?.camera);
  if (!camera || !livePage) return new Response(null, { status: 404 });
  const signal = AbortSignal.timeout(4900);
  const options = { cache: "no-store", redirect: "error", signal } as const;
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const res = await fetch(camera.source, options);
    if (!res.ok || Number(res.headers.get("content-length")) > 1_000_000) throw new Error();
    const live = biltmorePlayer(await res.text(), livePage);
    if (live) {
      const playlist = await fetch(live, options);
      if (
        playlist.ok &&
        playlist.headers.get("access-control-allow-origin") === "*" &&
        (await playlist.text()).trimStart().startsWith("#EXTM3U")
      )
        return Response.json({ live }, { headers });
      await playlist.body?.cancel();
    }
  } catch {
    /* An unavailable publisher falls back to their public recording. */
  }
  return Response.json({ live: null }, { headers });
}
