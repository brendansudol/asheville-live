// A static README preview drawn exclusively from source-controlled fixtures.
import { readFileSync, writeFileSync } from "node:fs";
import { samples } from "../src/data/samples";
import { scene } from "../src/lib/scene";

function escapeText(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
function card(id: string, i: number) {
  const s = samples.find((c) => c.id === id)!;
  if (!s.sample) throw Error("Preview expects a generated sample");
  const art = scene(s.id, false)!
    .replace(/^<svg [^>]*>/, "")
    .replace(/<\/svg>$/, "")
    .replace(/id="(\w+)"/g, 'id="card' + i + '-$1"')
    .replace(/url\(#(\w+)\)/g, "url(#card" + i + "-$1)");
  return `<g transform="translate(${16 + i * 324},16)">
 <g clip-path="url(#round)">
 <g transform="translate(-21,0) scale(.395)">${art}</g>
 <rect width="312" height="198" fill="url(#shade)"/>
 <rect x="12" y="12" width="65" height="22" rx="6" fill="#0c1013" fill-opacity=".85"/>
 <text x="45" y="27" text-anchor="middle" font-size="10" font-weight="600" letter-spacing="1.5">DEMO</text>
 <text x="16" y="157" font-size="17" font-weight="600">${escapeText(s.name)}</text>
 <text x="16" y="178" font-size="13" fill="#d7e4e9">${escapeText(s.area)}</text>
 </g>
 <rect x=".5" y=".5" rx="12" width="311" height="197" fill="none" stroke="#f1ffff" stroke-opacity=".13"/>
 </g>`;
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1316 230" width="1316" height="230" font-family="system-ui, sans-serif" fill="#f7fbfd">
<title>Asheville Live illustrated camera wall</title>
<desc>Four generated views of mountains, city, water and a high bridge. All are marked Demo.</desc>
<defs>
<clipPath id="round"><rect width="312" height="198" rx="12"/></clipPath>
<linearGradient id="shade" x2="0" y2="1"><stop offset=".42" stop-color="#081015" stop-opacity="0"/><stop offset="1" stop-color="#081015" stop-opacity=".96"/></linearGradient>
</defs>
<rect width="1316" height="230" rx="16" fill="#0c1013"/>
${["ridge-dawn", "market", "bend", "viaduct"].map(card).join("\n")}
</svg>\n`;
if (process.argv.includes("--check")) {
  if (readFileSync("docs/wall.svg", "utf8") !== svg)
    throw Error("Regenerate the preview with npm run preview:art");
} else writeFileSync("docs/wall.svg", svg);
