import type { JSHandle } from "playwright";
import type { Source } from "./sources";

// Only a single recvonly offer from the wall. Never accept remote ICE targets,
// audio, data channels or extra media. Local host candidates are gathered by the
// sending browser, never provided to the player by the incoming message.
export function validOffer(sdp: unknown): sdp is string {
  return (
    typeof sdp === "string" &&
    sdp.length < 16384 &&
    sdp.startsWith("v=0\r\n") &&
    /^m=video 9 UDP\/TLS\/RTP\/SAVPF /m.test(sdp) &&
    sdp.match(/^m=/gm)?.length === 1 &&
    /^a=recvonly\r?$/m.test(sdp) &&
    !/^\s*a\s*=\s*(?:candidate|remote-candidates|sendrecv|sendonly|sctp-port)/im.test(sdp) &&
    !/^c=(?!IN IP4 0\.0\.0\.0\r?$)/m.test(sdp)
  );
}

export interface Picture {
  fps: number;
  width: number;
}
export const quality = (width: number): Picture =>
  width >= 720
    ? { width: 1280, fps: 25 }
    : width >= 360
      ? { width: 640, fps: 16 }
      : width >= 220
        ? { width: 448, fps: 13 }
        : { width: 256, fps: 8 };

interface LocalPeer {
  sdp: string;
  resize: (quality: Picture) => Promise<void>;
  close: () => void;
}

export class Playback {
  private handle?: JSHandle<LocalPeer>;
  private closed = false;
  constructor(private width: number) {}
  async connect({ page, selector }: Source, offer: string) {
    if (this.closed) throw new Error("Stopped");
    const handle = await page.evaluateHandle(
      async ({ selector, offer, picture }) => {
        const element = document.querySelector(selector) as
          (HTMLVideoElement & { captureStream(): MediaStream }) | null;
        if (!element || !element.videoWidth || element.paused || element.readyState < 2)
          throw new Error("No video");
        const pc = new RTCPeerConnection({ iceServers: [] });
        const stream = element.captureStream();
        const controls = {
          close() {
            pc.close();
            stream.getTracks().forEach((t) => t.stop());
          },
        };
        try {
          const track = stream.getVideoTracks()[0];
          if (!track || track.readyState !== "live" || track.muted) throw new Error("No moving track");
          for (const audio of stream.getAudioTracks()) audio.stop();
          track.onended = controls.close;
          await pc.setRemoteDescription({ type: "offer", sdp: offer });
          const sender = pc.addTrack(track);
          await pc.setLocalDescription(await pc.createAnswer());
          const settings = {
            async resize({ width, fps }: { width: number; fps: number }) {
              const params = sender.getParameters();
              const enc = params.encodings?.[0];
              if (!enc) return;
              enc.maxFramerate = fps;
              enc.scaleResolutionDownBy = Math.max(1, element.videoWidth / width);
              enc.maxBitrate = width > 640 ? 2400000 : width * 1150;
              await sender.setParameters(params);
            },
          };
          await settings.resize(picture);
          if (pc.iceGatheringState !== "complete") {
            await new Promise<void>((resolve) => {
              const timeout = setTimeout(resolve, 2400);
              pc.onicegatheringstatechange = () => {
                if (pc.iceGatheringState === "complete") {
                  clearTimeout(timeout);
                  resolve();
                }
              };
            });
          }
          if (!pc.localDescription?.sdp.includes("a=candidate:")) throw new Error("No local candidate");
          return { sdp: pc.localDescription.sdp, resize: settings.resize, close: controls.close };
        } catch (error) {
          controls.close();
          throw error;
        }
      },
      { selector, offer, picture: quality(this.width) },
    );
    this.handle = handle;
    if (this.closed) {
      this.stop();
      throw new Error("Stopped");
    }
    return handle.evaluate((peer) => peer.sdp);
  }
  resize(width: number) {
    if (this.width === width || this.closed) return;
    this.width = width;
    void this.handle?.evaluate((peer, picture) => peer.resize(picture), quality(width)).catch(() => {});
  }
  stop() {
    this.closed = true;
    const handle = this.handle;
    this.handle = undefined;
    if (handle)
      void handle
        .evaluate((peer) => peer.close())
        .catch(() => {})
        .finally(() => handle.dispose().catch(() => {}));
  }
}
