import { samples } from "../data/samples";

// The fixture renderer accepts a sample ID only. It never interpolates catalog
// values or request text into markup. A fixed seed makes a view reproducible.
const palettes = [
  ["#294a87", "#ef9b83", "#ffe3a0", "#88557a", "#344461", "#143142"],
  ["#0e698a", "#99d6d4", "#ffe2a6", "#527fa3", "#356585", "#123547"],
  ["#116576", "#82d4c2", "#ffde92", "#57908b", "#296367", "#102e44"],
  ["#564977", "#f17e6e", "#ffcb84", "#b86272", "#543761", "#242543"],
  ["#688ebe", "#d8ede9", "#fff1cd", "#a8bbce", "#6482a5", "#233d5a"],
  ["#312656", "#a65f7c", "#ffb058", "#89476c", "#422950", "#1a1d38"],
  ["#196586", "#7fc7de", "#ffd28a", "#437f99", "#2c4f63", "#082d38"],
  ["#2e5661", "#e6b491", "#ffda91", "#bd795d", "#613e54", "#232738"],
] as const;

function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}
// Optional progress traces a 12-hour arc for the local photo gallery.
// Always consume the same random values so buildings and hills stay still.
export function scene(id: string, moving: boolean, progress?: number) {
  if (progress !== undefined && (!Number.isFinite(progress) || progress < 0 || progress > 1)) return;
  const index = samples.findIndex((s) => s.id === id);
  if (index < 0) return;
  const view = samples[index].category;
  const [sky, haze, sun, far, middle, ink] =
    palettes[(index + Math.floor(index / 8) * 3) % palettes.length];
  const roll = random(1049 * (index + 1));
  const n = (min: number, max: number) => Math.floor(min + roll() * (max - min));
  const many = (times: number, draw: (i: number) => string) =>
    Array.from({ length: times }, (_, i) => draw(i)).join("");
  const circle = (x: number, y: number, r: number, fill: string) =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
  const rect = (x: number, y: number, w: number, h: number, fill: string) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
  const path = (d: string, fill: string) => `<path fill="${fill}" d="${d}"/>`;
  const animate = (attribute: string, from: number, to: number, duration: number) =>
    moving
      ? `<animate attributeName="${attribute}" values="${from};${to};${from}" dur="${duration}s" repeatCount="indefinite"/>`
      : "";
  const height = n(90, 191);
  const sunX = progress === undefined ? 155 + ((index * 311) % 580) : Math.round(88 + 720 * progress);
  const sunY =
    progress === undefined ? height : Math.round(194 - (116 + index) * Math.sin(progress * Math.PI));
  const twilight =
    progress === undefined
      ? ""
      : `<rect width="896" height="504" fill="${progress < 0.5 ? "#e59672" : "#712e59"}" opacity="${(0.3 * Math.pow(Math.abs(2 * progress - 1), 2)).toFixed(3)}"/>`;
  const skyLayer =
    rect(0, 0, 896, 504, "url(#sky)") +
    circle(sunX, sunY, 111, "url(#glow)") +
    circle(sunX, sunY, n(32, 61), sun) +
    many(
      10,
      () =>
        `<rect x="${n(-170, 870)}" y="${n(50, 200)}" rx="8" width="${n(92, 354)}" height="${n(2, 12)}" opacity=".23" fill="${sun}">${animate("opacity", 0.08, 0.32, n(9, 25))}</rect>`,
    );
  const birds = 1 + (index % 5);
  const flight = `<g transform="translate(${n(-120, 308)} ${n(-42, 14)})"><g fill="none" stroke="${ink}" stroke-linecap="round" stroke-width="3.5">${moving ? '<animateTransform attributeName="transform" type="translate" values="-700 90;0 0;650 -30" begin="-24s" dur="51s" repeatCount="indefinite"/>' : ""}
 ${many(birds, (i) => `<path d="M${259 + i * 44} ${105 + Math.abs(i - 2) * 14}q8 -3 16 7q7 -11 16 -10"/>`)}</g></g>`;
  const hills = [far, middle, ink]
    .map((color, i) => {
      let y = 165 + i * 63 + n(-32, 50);
      const points = many(33, (j) => {
        y = Math.max(88 + i * 68, Math.min(237 + i * 58, y + n(-50, 49)));
        return `l7 ${n(-7, 5)} L${j * 29} ${y} `;
      });
      return `<g opacity="${i === 0 ? ".57" : i === 1 ? ".79" : "1"}">${path(`M-30 ${y} ${points}V520H-30Z`, color)}</g>`;
    })
    .join("");
  const tree = (x: number, y: number, h: number, color: string) => {
    const w = Math.floor(h * 0.26);
    return path(`M${x} ${y - h}l${w} ${h}h-${w * 2}Z`, color);
  };
  let foreground = "";
  if (view === "Mountains") {
    const snowy = id === "winter";
    if (snowy) foreground += path("M0 331 Q250 256 476 332T896 306V504H0Z", "#c7dcec");
    foreground += many(76, (i) =>
      tree(i * 12, 397, n(24, 82) + Math.floor(Math.abs(40 - i) * 1.8), snowy ? middle : ink),
    );
    foreground += path("M0 325Q196 422 388 393T896 348V504H0Z", snowy ? "#92accb" : ink);
    foreground += many(18, (i) => tree(i < 9 ? n(-10, 198) : n(713, 916), 475, n(102, 284), ink));
    if (snowy) foreground += many(44, () => circle(n(0, 896), n(0, 450), n(1, 4), "#efeeee"));
  } else if (view === "City") {
    foreground += many(17, (i) => {
      const x = i * 55 - 8,
        h = n(80, 225),
        y = 389 - h;
      const side = roll() < 0.5 ? middle : ink;
      return (
        rect(x + 17, y - 9, 26, 20, side) +
        rect(x, y, 55, h, side) +
        rect(x, y, 6, h, far) +
        many(Math.floor(h / 24) * 3, (j) =>
          rect(x + 12 + (j % 3) * 14, y + 10 + Math.floor(j / 3) * 23, 8, 11, roll() < 0.29 ? sun : ink),
        )
      );
    });
    foreground +=
      rect(0, 370, 896, 144, ink) + many(10, (i) => circle(i * 97, n(352, 392), n(20, 47), ink));
    foreground += many(
      10,
      (i) => rect(30 + i * 96, 340 + n(-10, 17), 3, 48, ink) + circle(31 + i * 96, 340, 5, sun),
    );
  } else if (view === "Water") {
    foreground +=
      rect(0, 295, 896, 209, "url(#water)") +
      many(80, () => {
        const y = n(299, 492),
          x = n(0, 885);
        return `<rect x="${x}" y="${y}" width="${n(14, 94)}" height="${n(1, 4)}" opacity=".27" fill="${Math.abs(x - sunX) < 88 ? sun : haze}">${animate("x", x, x + 24, n(5, 15))}</rect>`;
      });
    foreground += path("M0 268L196 307 350 322 0 352ZM896 280L608 324 496 332 896 358Z", ink);
    foreground += many(24, (i) => tree(i % 2 ? n(-10, 97) : n(812, 900), 357, n(50, 180), ink));
    foreground += path("M0 421L232 461 333 504H0ZM896 393L620 504H896Z", ink);
  } else {
    const y = n(260, 318);
    foreground +=
      many(28, (i) => tree(i * 34, 398, n(38, 139), ink)) +
      rect(0, y, 896, 23, ink) +
      rect(0, y + 3, 896, 2, haze) +
      rect(0, y + 22, 896, 8, middle) +
      many(5, (i) => rect(41 + i * 202, y + 28, 24, 210, ink));
    foreground += many(
      7,
      (i) =>
        `<g transform="translate(${i * 136} 0)">${moving ? `<animateTransform attributeName="transform" type="translate" from="${i % 2 ? -65 : 915} 0" to="${i % 2 ? 915 : -65} 0" begin="-${i * 2.2}s" dur="${i % 2 ? 15 : 19}s" repeatCount="indefinite"/>` : ""}${rect(0, y - 12, 49, 12, i % 2 ? sun : haze)}${rect(8, y - 19, 29, 8, middle)}${circle(9, y, 4, ink)}${circle(39, y, 4, ink)}</g>`,
    );
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="896" height="504" viewBox="0 0 896 504">
 <defs>
 <linearGradient id="sky" x2="0" y2="1"><stop stop-color="${sky}"/><stop offset=".48" stop-color="${haze}"/><stop offset=".85" stop-color="${sun}"/></linearGradient>
 <radialGradient id="glow"><stop stop-color="${sun}" stop-opacity=".52"/><stop offset="1" stop-color="${sun}" stop-opacity="0"/></radialGradient>
 <linearGradient id="water" x2="0" y2="1"><stop stop-color="${haze}"/><stop offset="1" stop-color="${sky}"/></linearGradient>
 </defs>${skyLayer}${flight}${hills}${foreground}${twilight}</svg>`;
}
