import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseCookies, stateCookie, verifyState } from "../../netlify/lib/shared";
import authCallback from "../../netlify/functions/auth-callback";
import authStart from "../../netlify/functions/auth-start";

describe("OAuth callback", () => {
  beforeEach(() => {
    process.env.COOKIE_SECRET = "test-cookie-secret-with-at-least-32-bytes";
  });

  afterEach(() => {
    delete process.env.COOKIE_SECRET;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    delete process.env.GOOGLE_REDIRECT_URI;
    vi.unstubAllGlobals();
  });

  it("accepts only a state value signed into the secure cookie", () => {
    const request = new Request("https://example.test", {
      headers: { cookie: stateCookie("state-123").split(";")[0] },
    });
    const stored = parseCookies(request).SongKart_oauth_state;
    expect(verifyState(stored, "state-123")).toBe(true);
    expect(verifyState(stored, "attacker-state")).toBe(false);
    expect(verifyState(undefined, "state-123")).toBe(false);
  });

  it("requests the scope required for YouTube rating and comment features", async () => {
    process.env.GOOGLE_CLIENT_ID = "test-client-id";
    process.env.GOOGLE_REDIRECT_URI = "https://songkart.example/.netlify/functions/auth-callback";
    const response = await authStart();
    const authorization = new URL(response.headers.get("location") ?? "");

    expect(authorization.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/youtube.force-ssl");
    expect(authorization.searchParams.get("include_granted_scopes")).toBe("true");
  });

  it("exchanges a validated callback code and sets an encrypted session cookie", async () => {
    process.env.GOOGLE_CLIENT_ID = "test-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
    process.env.GOOGLE_REDIRECT_URI = "https://SongKart.example/.netlify/functions/auth-callback";
    const fetchMock = vi.fn(async () => Response.json({
      access_token: "access-token-test",
      refresh_token: "refresh-token-test",
    }));
    vi.stubGlobal("fetch", fetchMock);
    const request = new Request("https://SongKart.example/.netlify/functions/auth-callback?code=auth-code&state=state-123", {
      headers: { cookie: stateCookie("state-123").split(";")[0] },
    });
    const response = await authCallback(request);
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://songkart.example/");
    const sessionCookie = response.headers.get("set-cookie") ?? "";
    expect(sessionCookie).toContain("SongKart_session=");
    expect(sessionCookie).not.toContain("refresh-token-test");
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
