import { demo, type WallSettings } from "./catalog";

// Next and the custom HTTP server have separate module caches in the same
// Node process. Only an entry point with an access boundary can opt in.
// A plain Next process never opens a configuration file or reads a secret.
const key = Symbol.for("asheville-live.wall.v1");
const runtime = globalThis as typeof globalThis & { [key]?: WallSettings };
export function registerWall(settings: WallSettings) {
  if (runtime[key] && runtime[key] !== settings) throw new Error("A wall is already registered.");
  runtime[key] = settings;
}
export function activeWall(): WallSettings {
  return runtime[key] ?? demo;
}
