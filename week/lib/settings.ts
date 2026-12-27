// Server configuration only. The wall's list is deliberately never consulted.
import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { z } from "zod";
import { dayStarts, type CalendarInput, type Camera } from "./calendar";
import { sampleInput, sampleViews } from "./sample";

const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/);
const label = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[^+=@-]/);
const instant = z.number().int().min(Date.UTC(2001, 0)).max(Date.UTC(2100, 0));
const url = z
  .string()
  .max(1800)
  .refine((s) => {
    if (!s.startsWith("https://") || /[\s\\]/.test(s)) return false;
    try {
      const u = new URL(s);
      return (
        !u.username &&
        !u.password &&
        !u.port &&
        !u.hash &&
        !/^(localhost|.+\.localhost|.+\.local|\[.*\]|\d+\.\d+\.\d+\.\d+)$/i.test(
          u.hostname,
        ) &&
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
const stillHosts = [
  "g1.ipcamlive.com",
  "i.ytimg.com",
  "preview.resortcams.com",
  "nchighpeaks.org",
];
const view = z
  .strictObject({
    id,
    name: label,
    area: label,
    provider: label,
    url,
    credit: url.optional(),
    fast: z.boolean(),
    still: url.optional(),
    preview: z.boolean().optional(),
    maxAgeMinutes: z.number().int().min(1).max(120).optional(),
    hls: url.optional(),
    embed: url.optional(),
  })
  .superRefine((v, ctx) => {
    const fail = (key: string) =>
      ctx.addIssue({
        code: "custom",
        message: "Unsupported source",
        path: [key],
      });
    if (!v.still && !v.hls && !v.embed) fail("source");
    if (v.hls && v.embed) fail("choose one player");
    if (v.preview && !v.still) fail("preview");
    if (
      v.still &&
      !stillHosts.some((host) => v.still?.startsWith("https://" + host + "/"))
    )
      fail("still");
    if (
      v.hls &&
      !/^https:\/\/stream\.resortcams\.com\/[A-Za-z0-9._/-]+\.m3u8$/.test(v.hls)
    )
      fail("hls");
    if (v.embed && !/^https:\/\/opencctv\.org\/embed\/[0-9]+$/.test(v.embed))
      fail("embed");
  });
const schema = z.strictObject({
  version: z.literal(1),
  name: id,
  first: instant,
  controlOpens: instant,
  views: z.array(view).min(1).max(9),
});
export type StudyView = z.infer<typeof view>;
export interface Study {
  name: string;
  first: number;
  controlOpens: number;
  views: StudyView[];
  demo: boolean;
}
function invalid(field: string): never {
  throw new Error("Check the study configuration (" + field + ").");
}
export function validateStudy(input: unknown): Study {
  const parsed = schema.safeParse(input);
  if (!parsed.success)
    return invalid(parsed.error.issues[0]?.path.join(".") || "schema");
  const { name, first, controlOpens, views } = parsed.data;
  if (name === "sample-winter-week") invalid("reserved name");
  if (controlOpens >= first) invalid("controlOpens");
  if (new Set(views.map((v) => v.id)).size !== views.length)
    invalid("duplicate view");
  dayStarts(first);
  return { name, first, controlOpens, views, demo: false };
}
export function loadStudy(
  env: Readonly<Record<string, string | undefined>>,
): Study {
  const file = env.AVL_WEEK_CONFIG_FILE,
    raw = env.AVL_WEEK_CONFIG;
  if (!file && !raw)
    return {
      name: "sample-winter-week",
      first: sampleInput.first,
      controlOpens: sampleInput.first - 12 * 3600000,
      views: sampleViews,
      demo: true,
    };
  if (file && raw) invalid("choose one input");
  if (file && !isAbsolute(file)) invalid("absolute file path");
  let input: unknown;
  try {
    const text = file ? readFileSync(file, "utf8") : raw!;
    if (text.length > 64 * 1024) return invalid("length");
    input = JSON.parse(text);
  } catch {
    return invalid("unreadable input");
  }
  return validateStudy(input);
}

export function calendarInput(study: Study): CalendarInput {
  const roster = study.views.map(
    ({ id, name, area, provider, url, credit, fast, hls, embed }): Camera => ({
      id,
      name,
      area,
      provider,
      url,
      ...(credit ? { credit } : {}),
      fast,
      partner: !!(hls || embed),
    }),
  );
  return { first: study.first, roster, demo: study.demo };
}
