import { randomBytes } from "node:crypto";
import { requiredEnv, stateCookie } from "../lib/shared";

export default async function handler(): Promise<Response> {
  const state = randomBytes(32).toString("base64url");
  const authorization = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authorization.search = new URLSearchParams({
    client_id: requiredEnv("GOOGLE_CLIENT_ID"),
    redirect_uri: requiredEnv("GOOGLE_REDIRECT_URI"),
    response_type: "code",
    // ✅ FIX: Rating videos needs the YouTube force-SSL scope; this includes read access.
    scope: "https://www.googleapis.com/auth/youtube.force-ssl",
    include_granted_scopes: "true",
    access_type: "offline",
    prompt: "consent",
    state,
  }).toString();
  return new Response(null, {
    status: 302,
    headers: {
      location: authorization.toString(),
      "set-cookie": stateCookie(state),
      "cache-control": "no-store",
    },
  });
}
