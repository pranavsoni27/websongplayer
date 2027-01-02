import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const COOKIE_NAME = "SongKart_session";
const STATE_COOKIE = "SongKart_oauth_state";

function secret(): Buffer {
  const value = process.env.COOKIE_SECRET;
  if (!value || Buffer.byteLength(value) < 32) throw new Error("COOKIE_SECRET must contain at least 32 bytes.");
  return createHmac("sha256", "SongKart-cookie-key").update(value).digest();
}

export function seal(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secret(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}

export function unseal(value: string): string {
  const data = Buffer.from(value, "base64url");
  if (data.length < 29) throw new Error("Invalid session cookie.");
  const decipher = createDecipheriv("aes-256-gcm", secret(), data.subarray(0, 12));
  decipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString("utf8");
}

function signState(state: string): string {
  const signature = createHmac("sha256", secret()).update(state).digest("base64url");
  return `${state}.${signature}`;
}

export function stateCookie(state: string): string {
  return cookie(STATE_COOKIE, signState(state), 600);
}

export function verifyState(cookieValue: string | undefined, incoming: string | null): boolean {
  if (!cookieValue || !incoming) return false;
  const [stored, signature] = cookieValue.split(".");
  if (!stored || !signature || stored !== incoming) return false;
  const expected = createHmac("sha256", secret()).update(stored).digest();
  const actual = Buffer.from(signature, "base64url");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function cookie(name: string, value: string, maxAge: number): string {
  return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

export function clearCookie(name: string): string {
  return cookie(name, "", 0);
}

export function parseCookies(request: Request): Record<string, string> {
  return Object.fromEntries(
    (request.headers.get("cookie") ?? "")
      .split(";")
      .map((part) => part.trim().split(/=(.*)/s, 2))
      .filter(([name, value]) => name && value !== undefined)
      .map(([name, value]) => [name, decodeURIComponent(value)]),
  );
}

export function json(data: unknown, status = 200, headers: Record<string, string> | Headers = {}): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("cache-control", "no-store");
  return Response.json(data, { status, headers: responseHeaders });
}

export function cookieHeaders(...values: string[]): Headers {
  const headers = new Headers({ "cache-control": "no-store" });
  values.forEach((value) => headers.append("set-cookie", value));
  return headers;
}

export async function exchangeRefreshToken(refreshToken: string): Promise<string> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: requiredEnv("GOOGLE_CLIENT_ID"),
      client_secret: requiredEnv("GOOGLE_CLIENT_SECRET"),
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  });
  const body = await response.json() as { access_token?: string; error?: string };
  if (!response.ok || !body.access_token) {
    throw new Error(body.error === "invalid_grant" ? "RECONNECT_REQUIRED" : "Could not refresh the Google session.");
  }
  return body.access_token;
}

export function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing server environment variable: ${name}`);
  return value;
}

export { STATE_COOKIE };
