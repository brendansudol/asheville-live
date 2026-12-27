import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const day = 86400;
const year = 365 * day;
const cookie = "__Host-avl-view";
const scope = "; Path=/; HttpOnly; Secure; SameSite=Lax";
export const forget = cookie + "=; Max-Age=0" + scope;

// scrypt with the 32 MiB OWASP parameters. Only run on a throttled password
// submission, never on media requests. Vercel only receives the encoded record.
function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    }),
  );
}

export async function createRecord(password: string) {
  if (password.length < 12 || password.length > 128 || /[\r\n\0]/.test(password))
    throw new Error("Use a single password of 12 to 128 characters.");
  const salt = randomBytes(16);
  const hash = await derive(password, salt);
  // An independent random signing key lets different instances authenticate
  // the same browser. Regenerating the record also retires old cookies.
  return "v1." + Buffer.concat([salt, hash, randomBytes(32)]).toString("base64url");
}

export class Credentials {
  private readonly salt: Buffer;
  private readonly hash: Buffer;
  private readonly key: Buffer;
  constructor(record: string) {
    const data = Buffer.from(record.slice(3), "base64url");
    if (data.length !== 80 || "v1." + data.toString("base64url") !== record)
      throw new Error("Invalid AVL_FAMILY_ACCESS configuration.");
    this.salt = data.subarray(0, 16);
    this.hash = data.subarray(16, 48);
    this.key = data.subarray(48);
  }

  async check(password: string) {
    return (
      password.length > 0 &&
      password.length <= 128 &&
      timingSafeEqual(await derive(password, this.salt), this.hash)
    );
  }

  private signature(host: string, value: string) {
    return createHmac("sha256", this.key)
      .update("asheville-live/v1\n" + host.toLowerCase() + "\n" + value)
      .digest("base64url");
  }

  issue(host: string, remember: boolean, now = Date.now()) {
    const expires = Math.floor(now / 1000) + (remember ? year : day);
    const value = expires + "." + randomBytes(16).toString("base64url");
    return (
      cookie +
      "=" +
      value +
      "." +
      this.signature(host, value) +
      scope +
      (remember ? "; Max-Age=" + year : "")
    );
  }

  accepts(host?: string, cookies?: string, now = Date.now()) {
    if (!host || !cookies) return false;
    const tokens = cookies.split(/;\s*/).filter((c) => c.startsWith(cookie + "="));
    if (tokens.length !== 1) return false;
    const match = /^(\d{10}\.[a-zA-Z0-9_-]{22})\.([a-zA-Z0-9_-]{43})$/.exec(
      tokens[0].slice(cookie.length + 1),
    );
    if (!match || Number(match[1].slice(0, 10)) <= Math.floor(now / 1000)) return false;
    return timingSafeEqual(Buffer.from(match[2]), Buffer.from(this.signature(host, match[1])));
  }
}
