import type { Frame } from "playwright";
import { setTimeout as wait } from "node:timers/promises";

export type Until = (ms: number, probe: () => Promise<boolean>, interval?: number) => Promise<boolean>;

// Shared by the desktop viewer and server renderer. The map owns its
// player and all of its own network requests. Only its public controls
// are operated here. A different or ambiguous camera must never start.
export async function selectMarker(
  frame: Frame,
  code: number,
  center: number[],
  until: Until,
  limit = 36000,
) {
  // The map sometimes replaces its marker while registering listeners.
  // Wait for it to settle. If it ignored the first selection, reselect
  // once while the same marker is still centered and no popup is open.
  let stable = 0;
  let selections = 0;
  let lastSelection = 0;
  let matched = false;
  const displayed = await until(
    limit,
    async () => {
      const choose = stable >= 2 && selections < 2 && Date.now() - lastSelection > 4000;
      const state = await frame.evaluate(
        ({ id, choose, center }) => {
          const shown = [...document.querySelectorAll<HTMLButtonElement>("button.showVideo")].filter(
            (b) => b.offsetWidth && b.offsetHeight,
          );
          if (shown.length) {
            const button = shown[0];
            return shown.length === 1 &&
              button.id === "showVideo-" + id &&
              button.dataset.cameraId === String(id) &&
              /^show video$/i.test(button.innerText.trim())
              ? "matched"
              : "other";
          }
          if (document.readyState !== "complete" || document.querySelector(".gm-style-iw"))
            return "pending";
          const pins = [
            ...document.querySelectorAll<HTMLElement>('.gm-style div[role="button"]'),
          ].filter((el) => {
            if (el.innerText.trim() || el.title || el.getAttribute("aria-label")) return false;
            const r = el.getBoundingClientRect();
            // DriveNC enlarges the same marker to 45 × 51 for touch input.
            // The centered pin still has to reveal the exact camera ID.
            const coarse = navigator.maxTouchPoints > 0 || matchMedia("(any-pointer: coarse)").matches;
            return (
              r.width >= 22 &&
              r.width <= (coarse ? 48 : 39) &&
              r.height >= 27 &&
              r.height <= (coarse ? 54 : 46) &&
              Math.abs(r.x + r.width / 2 - center[0]) < 8 &&
              Math.abs(r.y + r.height / 2 - center[1]) < 30
            );
          });
          if (pins.length !== 1) return "pending";
          if (!choose) return "centered";
          pins[0].click();
          return "selected";
        },
        { id: code, choose, center },
      );
      if (state === "selected") {
        lastSelection = Date.now();
        selections++;
      }
      stable = state === "centered" ? stable + 1 : 0;
      matched = state === "matched";
      return matched || state === "other";
    },
    410,
  );
  if (!displayed) return false;
  if (!matched) return "mismatch";
  // Allow the preview carousel to settle before requesting video.
  await until(3000, () =>
    frame.evaluate(() =>
      [...document.querySelectorAll<HTMLImageElement>("img.cctvImage")].some(
        (img) => img.complete && img.naturalWidth && img.offsetWidth,
      ),
    ),
  );
  await wait(550);
  return true;
}

export async function showVideo(frame: Frame, code: number) {
  const started = await frame.evaluate((id) => {
    const element = document.getElementById("showVideo-" + id);
    if (
      !(element instanceof HTMLButtonElement) ||
      element.disabled ||
      !element.offsetWidth ||
      !element.matches("button.showVideo") ||
      element.dataset.cameraId !== String(id) ||
      !/^show video$/i.test(element.innerText.trim())
    )
      return false;
    // Mute the new media element as it is attached. Nothing reads or
    // rewrites a player URL, a request, a credential, or a cookie.
    const watcher = new MutationObserver(() => {
      const v = document.getElementById(id + "-video_html5_api");
      if (!(v instanceof HTMLVideoElement)) return;
      v.muted = true;
      v.playsInline = true;
      watcher.disconnect();
    });
    watcher.observe(document.body, { childList: true, subtree: true });
    window.setTimeout(() => watcher.disconnect(), 30000);
    element.click();
    return true;
  }, code);
  return started;
}
