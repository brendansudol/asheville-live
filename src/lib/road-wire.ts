// One socket carries the current set of visible road cameras. Video packets
// start with a two-byte DriveNC camera number followed by a one-byte kind.
// The remainder is one initialization segment or a complete MP4 fragment.
export const roadPath = "/api/roads/live";
export const roadLimit = 8;
export const videoMime = 'video/mp4; codecs="avc1.42E01F"';
export const INIT = 0;
export const MEDIA = 1;
export const headerLength = 3;
export type RequestView = { type: "watch"; ids: number[]; focus: number | null };
export type Notice =
  | { type: "queued"; id: number; delay?: number }
  | { type: "retrying"; id: number; delay?: number }
  | { type: "starting" | "unavailable" | "busy"; id: number };
export function readChunk(packet: ArrayBuffer) {
  if (packet.byteLength < headerLength + 8 || packet.byteLength > 1_600_000) return null;
  const view = new DataView(packet);
  const id = view.getUint16(0);
  const type = view.getUint8(2);
  if (type !== INIT && type !== MEDIA) return null;
  return { id, type, data: packet.slice(headerLength) };
}
