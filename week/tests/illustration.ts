import sharp from "sharp";
import { scene } from "../../src/lib/scene";
import { sampleCalendar } from "../lib/sample";
import type { Id } from "../lib/calendar";
import type { Raw } from "../lib/picture";
import { time } from "../lib/view";

// The operator build excludes tests. Local art reuses the wall renderer.
// No configured camera URL, caption or real pixels are used to draw a sample.
const illustrations = new Map([
  ["ridge", "ridge-dawn"],
  ["city", "skyline"],
  ["market", "market"],
  ["horizon", "uptown"],
  ["winter", "winter"],
  ["terrace", "terrace"],
  ["spruce", "spruce"],
  ["cascade", "rapids"],
  ["lookout", "lookout"],
]);

export async function still(id: Id, slot: number): Promise<Raw> {
  const first = sampleCalendar.starts[sampleCalendar.dayNumber(slot)];
  const progress = slot ? (slot - first) / 43200000 : 0.18;
  const svg = scene(illustrations.get(id) ?? "", false, progress);
  if (!svg || !sampleCalendar.due(slot).some((c) => c.id === id))
    throw Error("Unknown illustration or slot");
  const label = slot ? time(slot) : "Test";
  const caption = `<rect x="22" y="20" width="223" height="43" rx="7" fill="#071a23" opacity=".75"/><text x="35" y="49" fill="#f2f8fa" font-family="sans-serif" font-size="23">DEMO · ${label}</text>`;
  const data = await sharp(
    Buffer.from(svg.replace("</svg>", caption + "</svg>")),
  )
    .webp({ effort: 2 })
    .toBuffer();
  return { data, method: "still" };
}
