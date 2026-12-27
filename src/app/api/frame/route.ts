import { activeWall } from "@/data/runtime";
import { scene } from "@/lib/scene";
import { cacheHeaders, getFrame } from "@/lib/frames";

export const runtime = "nodejs";
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const camera = activeWall().cameras.find((c) => c.id === query.get("id"));
  const size = query.get("size");
  if (
    !camera ||
    camera.feed.kind === "external" ||
    !camera.feed.frame ||
    (size !== null && size !== "full" && size !== "thumb") ||
    query.getAll("id").length !== 1 ||
    query.getAll("size").length > 1 ||
    [...query.keys()].some(
      (k) =>
        k !== "id" &&
        k !== "size" &&
        !(camera.sample && k === "motion" && query.get(k) === "1" && query.getAll(k).length === 1),
    )
  ) {
    return new Response(null, { status: 404 });
  }
  if (camera.sample) {
    const svg = scene(camera.id, query.get("motion") === "1");
    if (!svg) return new Response(null, { status: 404 });
    return new Response(svg, {
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox; frame-ancestors 'none'",
      },
    });
  }
  try {
    const { buffer, modified, checked } = await getFrame(camera, size ?? "preview");
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "image/webp",
        "Content-Length": String(buffer.length),
        "X-Checked-At": String(checked),
        ...(modified !== null ? { "X-Frame-Updated": String(modified) } : {}),
        ...cacheHeaders(Math.min(300, Math.round(camera.feed.refresh * 0.8))),
      },
    });
  } catch {
    return new Response(null, { status: 503, headers: { ...cacheHeaders(15), "Retry-After": "30" } });
  }
}
