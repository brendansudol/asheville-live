// Read only the single media link the public Biltmore page publishes for
// its own live player. There is no user-supplied destination, cookie or login.
export function biltmorePlayer(html: string, expected: { key: string; path: string }) {
  const match = /\bvar\s+json_base\s*=\s*([^\r\n]+?);\s*(?:\r?\n|$)/.exec(html);
  if (!match) return null;
  try {
    const cam = JSON.parse(match[1])?.cam?.[expected.key];
    if (cam?.liveon !== true || typeof cam.stream !== "string") return null;
    const url = new URL(cam.stream);
    if (
      url.protocol !== "https:" ||
      url.port ||
      url.username ||
      url.password ||
      url.hash ||
      !/^videos(?:-?\d+)?\.earthcam\.com$/.test(url.hostname) ||
      url.pathname !== expected.path
    )
      return null;
    return url.href;
  } catch {
    return null;
  }
}
