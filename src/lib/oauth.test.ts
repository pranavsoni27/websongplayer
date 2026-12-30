import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseCookies, stateCookie, verifyState } from "../../netlify/lib/shared";
import authCallback from "../../netlify/functions/auth-callback";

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
    const stored = parseCookies(request).sonora_oauth_state;
    expect(verifyState(stored, "state-123")).toBe(true);
    expect(verifyState(stored, "attacker-state")).toBe(false);
    expect(verifyState(undefined, "state-123")).toBe(false);
  });

  it("exchanges a validated callback code and sets an encrypted session cookie", async () => {
    process.env.GOOGLE_CLIENT_ID = "test-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
    process.env.GOOGLE_REDIRECT_URI = "https://sonora.example/.netlify/functions/auth-callback";
    const fetchMock = vi.fn(async () => Response.json({
      access_token: "access-token-test",
      refresh_token: "refresh-token-test",
    }));
    vi.stubGlobal("fetch", fetchMock);
    const request = new Request("https://sonora.example/.netlify/functions/auth-callback?code=auth-code&state=state-123", {
      headers: { cookie: stateCookie("state-123").split(";")[0] },
    });
    const response = await authCallback(request);
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://sonora.example/");
    const sessionCookie = response.headers.get("set-cookie") ?? "";
    expect(sessionCookie).toContain("sonora_session=");
    expect(sessionCookie).not.toContain("refresh-token-test");
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
