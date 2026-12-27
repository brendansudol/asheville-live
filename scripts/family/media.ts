// The source is the selected video *as displayed by DriveNC*. Its playback
// session, media requests, URLs, and credentials never leave that page.
// Only silent, re-encoded frames can cross the boundary to the wall.
import type { Frame } from "playwright";
import { setTimeout as wait } from "node:timers/promises";
import {
  EncodedPacket,
  EncodedVideoPacketSource,
  Mp4OutputFormat,
  NullTarget,
  Output,
} from "mediabunny";

export type Picture = { width: number; height: number; fps: number; bitrate: number };
export const tile: Picture = { width: 480, height: 270, fps: 9, bitrate: 228000 };
export const full: Picture = { width: 896, height: 504, fps: 15, bitrate: 860000 };
export const codec = "avc1.42E01F";
export type Segment = { init: Buffer; media: Buffer };
type Packet = { time: number; key: boolean; data: string; config?: string };

// The muxer emits self-contained fragments starting at keyframes. NullTarget
// prevents full-file accumulation on an hours-long wall. No file is written.
export async function fragmenter(picture: Picture, receive: (chunk: Segment) => void) {
  let ftyp: Buffer | undefined;
  let moof: Buffer | undefined;
  let init: Buffer | undefined;
  const format = new Mp4OutputFormat({
    fastStart: "fragmented",
    minimumFragmentDuration: 0.35,
    onFtyp(bytes) {
      ftyp = Buffer.from(bytes);
    },
    onMoov(bytes) {
      if (ftyp) init = Buffer.concat([ftyp, bytes]);
    },
    onMoof(bytes) {
      moof = Buffer.from(bytes);
    },
    onMdat(bytes) {
      if (moof && init) receive({ init, media: Buffer.concat([moof, bytes]) });
      moof = undefined;
    },
  });
  const output = new Output({ format, target: new NullTarget() });
  const encoder = new EncodedVideoPacketSource("avc");
  output.addVideoTrack(encoder);
  await output.start();
  let base = -1;
  return {
    async push(packet: Packet) {
      if (base < 0) {
        if (!packet.key || !packet.config) return;
        base = packet.time;
      }
      const bytes = Buffer.from(packet.data, "base64");
      const metadata = packet.config
        ? {
            decoderConfig: {
              codec,
              codedWidth: picture.width,
              codedHeight: picture.height,
              description: Buffer.from(packet.config, "base64"),
            },
          }
        : undefined;
      const video = new EncodedPacket(
        bytes,
        packet.key ? "key" : "delta",
        (packet.time - base) / 1e6,
        1 / picture.fps,
      );
      await encoder.add(video, metadata);
    },
    close: () => output.cancel(),
  };
}

// This function executes in the disposable server-side browser. Keep it
// self-contained. Reading video.currentTime alone is insufficient, as it can
// jump to a live offset before the first frame is actually available.
function startEncoding({ id, picture, codec }: { id: number; picture: Picture; codec: string }) {
  const el = document.getElementById(id + "-video_html5_api");
  if (!(el instanceof HTMLVideoElement) || el.readyState < 2 || !el.videoWidth || el.paused)
    throw new Error("No decoded picture");
  const video = el;
  const packets: Packet[] = [];
  let lastPicture = -1;
  let lastKey = -Infinity;
  let lastConfig: string | undefined;
  let broken = false;
  function base64(bytes: Uint8Array) {
    let text = "";
    for (let index = 0; index < bytes.byteLength; index += 8192)
      text += String.fromCharCode(...bytes.subarray(index, index + 8192));
    return btoa(text);
  }
  const encoder = new VideoEncoder({
    output(data, info) {
      if (packets.length >= 32 || data.byteLength > 512 * 1024) {
        broken = true;
        return;
      }
      const raw = new Uint8Array(data.byteLength);
      data.copyTo(raw);
      const desc = info?.decoderConfig?.description;
      if (desc)
        lastConfig = base64(
          ArrayBuffer.isView(desc)
            ? new Uint8Array(desc.buffer, desc.byteOffset, desc.byteLength)
            : new Uint8Array(desc),
        );
      packets.push({
        time: data.timestamp,
        key: data.type === "key",
        data: base64(raw),
        config: data.type === "key" ? lastConfig : undefined,
      });
    },
    error() {
      broken = true;
    },
  });
  encoder.configure({
    codec,
    width: picture.width,
    height: picture.height,
    framerate: picture.fps,
    bitrate: picture.bitrate,
    latencyMode: "realtime",
    avc: { format: "avc" },
  });
  const tick = window.setInterval(
    () => {
      if (broken || !video.isConnected || video.error) {
        broken = true;
        window.clearInterval(tick);
        return;
      }
      if (!video.muted) video.muted = true;
      if (video.paused || video.readyState < 2 || !video.videoWidth || encoder.encodeQueueSize > 1)
        return;
      const count = video.getVideoPlaybackQuality().totalVideoFrames;
      if (!count || count === lastPicture) return;
      lastPicture = count;
      const now = performance.now();
      const keyFrame = now - lastKey >= 590;
      if (keyFrame) lastKey = now;
      try {
        const frame = new VideoFrame(video, { timestamp: Math.round(now * 1000) });
        try {
          encoder.encode(frame, { keyFrame });
        } finally {
          frame.close();
        }
      } catch {
        broken = true;
      }
    },
    Math.round(1000 / picture.fps),
  );
  return {
    take() {
      if (broken) throw new Error("Picture interrupted");
      return packets.splice(0);
    },
    stop() {
      window.clearInterval(tick);
      if (encoder.state !== "closed") encoder.close();
      packets.length = 0;
    },
  };
}

export async function playMedia(
  page: Frame,
  id: number,
  signal: AbortSignal,
  size: () => Picture,
  receive: (chunk: Segment) => void,
) {
  let lastVideo = Date.now();
  while (!signal.aborted) {
    const picture = size();
    const handle = await page.evaluateHandle(startEncoding, { id, picture, codec });
    try {
      const mux = await fragmenter(picture, receive);
      try {
        while (!signal.aborted && size() === picture) {
          const packets = await handle.evaluate((reader) => reader.take());
          signal.throwIfAborted();
          for (const packet of packets) await mux.push(packet);
          if (packets.length) lastVideo = Date.now();
          if (Date.now() - lastVideo > 14500) throw new Error("Picture stopped");
          await wait(170, undefined, { signal });
        }
      } finally {
        await mux.close().catch(() => {});
      }
    } finally {
      await handle.evaluate((reader) => reader.stop()).catch(() => {});
      await handle.dispose().catch(() => {});
    }
  }
}
