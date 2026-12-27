// This endpoint advertises only the optional local WebRTC relay. In-window controls are independent.
// The loopback server handles this URL itself when local video is enabled.
export const dynamic = "force-static";
export function GET() {
  return Response.json({ enabled: false });
}
