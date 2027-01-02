import { clearCookie, COOKIE_NAME, cookie, cookieHeaders, parseCookies, requiredEnv, seal, verifyState, STATE_COOKIE } from "../lib/shared";

type TokenResponse = { access_token?: string; refresh_token?: string; error?: string };

export default async function handler(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const cookies = parseCookies(request);
  const state = url.searchParams.get("state");
  if (!verifyState(cookies[STATE_COOKIE], state)) {
    return new Response("OAuth state validation failed. Return to SongKart and try again.", { status: 400 });
  }
  const code = url.searchParams.get("code");
  if (!code || url.searchParams.has("error")) {
    const headers = cookieHeaders(clearCookie(STATE_COOKIE));
    headers.set("location", new URL("/?connect=cancelled", url.origin).toString());
    return new Response(null, { status: 302, headers });
  }

  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: requiredEnv("GOOGLE_CLIENT_ID"),
      client_secret: requiredEnv("GOOGLE_CLIENT_SECRET"),
      redirect_uri: requiredEnv("GOOGLE_REDIRECT_URI"),
      grant_type: "authorization_code",
    }),
  });
  const tokens = await tokenResponse.json() as TokenResponse;
  if (!tokenResponse.ok || !tokens.access_token || !tokens.refresh_token) {
    return new Response("Google did not return a refresh token. Reconnect and approve offline access.", { status: 400 });
  }

  const allowedChannel = process.env.ALLOWED_CHANNEL_ID;
  if (allowedChannel) {
    const channelResponse = await fetch("https://youtube.googleapis.com/youtube/v3/channels?part=id&mine=true", {
      headers: { authorization: `Bearer ${tokens.access_token}` },
    });
    const channelData = await channelResponse.json() as { items?: Array<{ id: string }> };
    if (!channelResponse.ok || !channelData.items?.some((channel) => channel.id === allowedChannel)) {
      await fetch("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: tokens.refresh_token }),
      });
      return new Response("This deployment is restricted to a different YouTube channel.", {
        status: 403,
        headers: { "set-cookie": clearCookie(STATE_COOKIE) },
      });
    }
  }

  const headers = cookieHeaders(
    cookie(COOKIE_NAME, seal(JSON.stringify({ refreshToken: tokens.refresh_token })), 60 * 60 * 24 * 30),
    clearCookie(STATE_COOKIE),
  );
  headers.set("location", new URL("/", url.origin).toString());
  return new Response(null, { status: 302, headers });
}
