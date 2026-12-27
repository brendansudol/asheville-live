// Node only. Read once at process launch, before the protected server accepts requests.
import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { gunzipSync } from "node:zlib";
import { z } from "zod";
import { demo, type WallSettings } from "./catalog";
import { embedOrigins } from "../lib/embed-origins";
import { categories } from "../lib/model";

const label = z.string().trim().min(1).max(512);
const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/);
const url = z
  .string()
  .max(1800)
  .refine((s) => {
    if (!s.startsWith("https://") || /[\s\\]/u.test(s)) return false;
    try {
      const u = new URL(s);
      return (
        !u.username &&
        !u.password &&
        !u.port &&
        !/^(localhost|.+\.localhost|.+\.local|\[.*\]|\d+\.\d+\.\d+\.\d+)$/i.test(u.hostname) &&
        ![...u.searchParams.keys()].some((k) =>
          /^(key|token|access_token|signature|password|authorization|secret|api_key|auth|_vercel_share|x-amz-.+)$/i.test(
            k,
          ),
        )
      );
    } catch {
      return false;
    }
  });
const origin = z.string().refine((s) => url.safeParse(s).success && new URL(s).origin === s);
const refresh = z.number().int().min(15).max(86400);
const roadId = z.number().int().positive().max(65535);
const road = z.strictObject({ id: roadId, code: label });
const player = z.union([
  url,
  z.string().regex(/^\/river\.html\?autoplay=1(?:#[a-z0-9][a-z0-9-]{0,63})?$/),
]);
const feed = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("player"),
    player,
    frame: url.optional(),
    fullFrame: url.optional(),
    wall: z.boolean(),
    refresh,
    localVideo: z.boolean().optional(),
    credit: url.optional(),
    partner: z.boolean().optional(),
    format: z.enum(["hls", "video"]).optional(),
    replay: url.optional(),
  }),
  z.strictObject({
    kind: z.literal("snapshot"),
    frame: url,
    fullFrame: url.optional(),
    refresh,
    driveNC: road.optional(),
  }),
  z.strictObject({ kind: z.literal("external"), localVideo: z.boolean().optional() }),
]);
const camera = z.strictObject({
  id,
  name: label,
  area: label,
  category: z.enum(categories),
  coords: z.tuple([z.number().min(-85).max(85), z.number().min(-180).max(180)]),
  precision: z.enum(["site", "approximate", "area"]),
  provider: label,
  source: url,
  description: label,
  tags: label.optional(),
  feed,
});
const schema = z.strictObject({
  version: z.literal(1),
  cameras: z.array(camera).min(1).max(200),
  traffic: z.array(id).max(64).optional(),
  boards: z.array(z.tuple([label, z.number().int().positive(), z.array(roadId)])).default([]),
  frameOrigins: z.array(origin).max(80).default([]),
  river: z.strictObject({ primary: z.uuid(), alternate: z.uuid() }).optional(),
  livePage: z
    .strictObject({
      camera: id,
      key: z.string().regex(/^[a-zA-Z0-9_-]+$/),
      path: z.string().regex(/^\/[A-Za-z0-9._/-]+\.m3u8$/),
    })
    .optional(),
  weather: z.boolean().default(false),
});
const invalid = (field: string): never => {
  throw new Error("Check the wall configuration (" + field + ").");
};
export function validateWall(input: unknown): WallSettings {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error.issues[0]?.path.join(".") || "schema");
  const { cameras, boards, river, livePage, frameOrigins, weather } = parsed.data;
  const ids = new Set<string>(),
    roads = new Set<number>();
  const origins = new Set(frameOrigins);
  for (const c of cameras) {
    if (ids.has(c.id)) invalid("duplicate camera");
    ids.add(c.id);
    const f = c.feed;
    if (f.kind === "external") continue;
    for (const u of [f.frame, f.fullFrame])
      if (u && !origins.has(new URL(u).origin)) invalid("frameOrigins");
    if (f.kind === "snapshot" && f.driveNC) {
      const road = f.driveNC;
      if (
        roads.has(road.id) ||
        c.category !== "Traffic" ||
        c.id !== "nc-" + road.id ||
        f.frame !== "https://www.drivenc.gov/map/Cctv/" + road.id
      )
        invalid("traffic identity");
      roads.add(road.id);
    }
    if (f.kind === "player") {
      if (f.player.startsWith("/river")) {
        if (!river || f.format || f.localVideo) invalid("river");
      } else if (!f.format && !embedOrigins.has(new URL(f.player).origin)) invalid("iframe origin");
      if (f.replay && (!f.partner || f.format !== "hls")) invalid("replay");
      if (f.localVideo && (f.format || !/^https:\/\/live\d+\.brownrice\.com\/embed\//.test(f.player)))
        invalid("local video");
    }
  }
  if (livePage) {
    const f = cameras.find((c) => c.id === livePage.camera)?.feed;
    if (f?.kind !== "player" || !f.partner || f.format !== "hls" || f.replay) invalid("livePage.camera");
  }
  const hints = boards.flatMap((b) => b[2]);
  if (hints.length !== new Set(hints).size || hints.some((n) => !roads.has(n)))
    invalid("board identity");
  const traffic =
    parsed.data.traffic ??
    cameras
      .filter((c) => c.category === "Traffic")
      .map((c) => c.id)
      .slice(0, 8);
  if (
    new Set(traffic).size !== traffic.length ||
    traffic.some((id) => !cameras.some((c) => c.id === id && c.category === "Traffic"))
  )
    invalid("traffic selection");
  return { cameras, boards, river, livePage, traffic, weather, demo: false };
}

const maximum = 512 * 1024;
export function loadWall(env: Readonly<Record<string, string | undefined>>): WallSettings {
  const file = env.AVL_WALL_CONFIG_FILE,
    packed = env.AVL_WALL_CONFIG;
  if (!file && !packed) return demo;
  if (file && packed) return invalid("choose a single input");
  if (file && !isAbsolute(file)) return invalid("absolute file path");
  let raw: unknown;
  try {
    const data = file
      ? readFileSync(file)
      : packed?.startsWith("gz:")
        ? gunzipSync(Buffer.from(packed.slice(3), "base64"), { maxOutputLength: maximum })
        : Buffer.from(packed ?? "");
    if (data.length > maximum) return invalid("length");
    raw = JSON.parse(data.toString("utf8"));
  } catch {
    return invalid("unreadable input");
  }
  return validateWall(raw);
}
