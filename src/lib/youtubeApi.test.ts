import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import apiHandler from "../../netlify/functions/api";
import { COOKIE_NAME, seal } from "../../netlify/lib/shared";

describe("YouTube engagement API", () => {
  beforeEach(() => {
    process.env.COOKIE_SECRET = "test-cookie-secret-with-at-least-32-bytes";
    process.env.GOOGLE_CLIENT_ID = "test-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "test-client-secret";
  });

  afterEach(() => {
    delete process.env.COOKIE_SECRET;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    vi.unstubAllGlobals();
  });

  function sessionCookie() {
    const sealed = seal(JSON.stringify({ refreshToken: "test-refresh-token" }));
    return `${COOKIE_NAME}=${sealed}`;
  }

  it("returns one page of YouTube comments with author metadata", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      if (String(input).includes("oauth2.googleapis.com")) {
        return Response.json({ access_token: "test-access-token" });
      }
      return Response.json({
        items: [{
          id: "comment-1",
          snippet: {
            topLevelComment: {
              id: "comment-1",
              snippet: {
                authorDisplayName: "Listener",
                authorProfileImageUrl: "https://example.test/avatar.jpg",
                textDisplay: "A comment",
                publishedAt: "2025-01-01T00:00:00Z",
                likeCount: 7,
              },
            },
          },
        }],
        nextPageToken: "next-page",
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await apiHandler(new Request("https://example.test/api/comments?videoId=abcdefghijk&pageToken=page-one", {
      headers: { cookie: sessionCookie() },
    }));
    const body = await response.json() as {
      comments: Array<{ id: string; authorName: string; avatarUrl: string; text: string; publishedAt: string; likeCount: number }>;
      nextPageToken: string;
    };

    expect(response.status).toBe(200);
    expect(body.comments[0]).toMatchObject({
      id: "comment-1",
      authorName: "Listener",
      avatarUrl: "https://example.test/avatar.jpg",
      text: "A comment",
      likeCount: 7,
    });
    expect(body.nextPageToken).toBe("next-page");
    expect(String(fetchMock.mock.calls[1][0])).toContain("pageToken=page-one");
  });

  it("posts a like or unlike rating to YouTube", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input, init) => {
      if (String(input).includes("oauth2.googleapis.com")) {
        return Response.json({ access_token: "test-access-token" });
      }
      expect(String(input)).toContain("videos/rate");
      expect(new URL(String(input)).searchParams.get("rating")).toBe("none");
      expect(init?.method).toBe("POST");
      return new Response(null, { status: 204 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await apiHandler(new Request("https://example.test/api/rate", {
      method: "POST",
      headers: { cookie: sessionCookie(), "content-type": "application/json" },
      body: JSON.stringify({ id: "abcdefghijk", rating: "none" }),
    }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, rating: "none" });
  });

  it("returns the specific disabled-comments error", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      if (String(input).includes("oauth2.googleapis.com")) {
        return Response.json({ access_token: "test-access-token" });
      }
      return Response.json({
        error: { errors: [{ reason: "commentsDisabled" }], message: "Comments are disabled." },
      }, { status: 403 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const response = await apiHandler(new Request("https://example.test/api/comments?videoId=abcdefghijk", {
      headers: { cookie: sessionCookie() },
    }));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "COMMENTS_DISABLED" });
  });
});
