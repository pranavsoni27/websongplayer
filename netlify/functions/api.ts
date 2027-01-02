import { clearCookie, COOKIE_NAME, cookieHeaders, json, parseCookies, unseal, exchangeRefreshToken } from "../lib/shared";

type YoutubeItem = {
  id: string | { videoId?: string };
  snippet?: {
    title?: string;
    channelTitle?: string;
    channelId?: string;
    publishedAt?: string;
    categoryId?: string;
    thumbnails?: Record<string, { url: string; width?: number; height?: number }>;
    resourceId?: { videoId?: string };
  };
  contentDetails?: { duration?: string; videoId?: string };
  status?: { embeddable?: boolean; privacyStatus?: string };
  statistics?: { likeCount?: string; commentCount?: string };
  topLevelComment?: {
    id?: string;
    snippet?: {
      authorDisplayName?: string;
      authorProfileImageUrl?: string;
      textDisplay?: string;
      publishedAt?: string;
      likeCount?: number;
    };
  };
};

function countFromApi(value?: string): number | undefined {
  if (value === undefined || !/^\d+$/.test(value)) return undefined;
  const count = Number(value);
  return Number.isSafeInteger(count) ? count : undefined;
}

export function mapVideo(item: YoutubeItem) {
  const id = typeof item.id === "string" ? item.id : item.id.videoId ?? "";
  const snippet = item.snippet;
  return {
    id,
    title: snippet?.title ?? "Unavailable video",
    channelTitle: snippet?.channelTitle ?? "",
    channelId: snippet?.channelId ?? "",
    publishedAt: snippet?.publishedAt ?? "",
    categoryId: snippet?.categoryId ?? "",
    duration: item.contentDetails?.duration ?? "",
    embeddable: item.status?.embeddable !== false,
    thumbnails: snippet?.thumbnails ?? {},
    likeCount: countFromApi(item.statistics?.likeCount),
    commentCount: countFromApi(item.statistics?.commentCount),
  };
}

// ✅ NEW: Share authenticated requests for reads and user rating updates.
async function youtube(path: string, token: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const headers = new Headers(init?.headers);
  headers.set("authorization", `Bearer ${token}`);
  const response = await fetch(`https://youtube.googleapis.com/youtube/v3/${path}`, {
    ...init,
    headers,
  });
  let result: Record<string, unknown> = {};
  if (response.status !== 204) {
    try {
      result = await response.json() as Record<string, unknown>;
    } catch {
      if (response.ok) throw new Error("YouTube returned an invalid response.");
    }
  }
  if (!response.ok) {
    const apiError = result.error as { errors?: Array<{ reason?: string }>; message?: string } | undefined;
    const reason = apiError?.errors?.[0]?.reason;
    if (reason === "commentsDisabled") throw Object.assign(new Error("COMMENTS_DISABLED"), { status: response.status });
    if (reason === "insufficientPermissions") throw Object.assign(new Error("YOUTUBE_PERMISSION_REQUIRED"), { status: response.status });
    const status = response.status === 403 && reason === "quotaExceeded" ? "QUOTA_EXCEEDED" : "YOUTUBE_API_ERROR";
    throw Object.assign(new Error(status === "QUOTA_EXCEEDED" ? status : apiError?.message ?? status), { status: response.status });
  }
  return result;
}

async function getVideoDetails(token: string, ids: string[]): Promise<ReturnType<typeof mapVideo>[]> {
  const details = new Map<string, ReturnType<typeof mapVideo>>();
  for (let start = 0; start < ids.length; start += 50) {
    const params = new URLSearchParams({
      part: "snippet,contentDetails,status,statistics",
      id: ids.slice(start, start + 50).join(","),
    });
    const response = await youtube(`videos?${params}`, token) as { items?: YoutubeItem[] };
    for (const item of response.items ?? []) {
      const video = mapVideo(item);
      if (video.id && video.embeddable) details.set(video.id, video);
    }
  }
  return ids.map((id) => details.get(id)).filter((item): item is ReturnType<typeof mapVideo> => Boolean(item));
}

async function getLiked(token: string): Promise<{ videos: unknown[]; skipped: number }> {
  const liked: YoutubeItem[] = [];
  let pageToken = "";
  do {
    const params = new URLSearchParams({ part: "snippet,contentDetails,status,statistics", myRating: "like", maxResults: "50" });
    if (pageToken) params.set("pageToken", pageToken);
    const response = await youtube(`videos?${params}`, token) as { items?: YoutubeItem[]; nextPageToken?: string };
    liked.push(...(response.items ?? []));
    pageToken = response.nextPageToken ?? "";
  } while (pageToken && liked.length < 1000);
  const skipped = liked.filter((item) => item.status?.privacyStatus === "private" || item.status?.embeddable === false).length;
  const videos = liked.map(mapVideo).filter((video) => video.id && video.embeddable);
  return { videos, skipped };
}

async function getPlaylists(token: string): Promise<unknown[]> {
  const rows: YoutubeItem[] = [];
  let pageToken = "";
  do {
    const params = new URLSearchParams({ part: "snippet,contentDetails", mine: "true", maxResults: "50" });
    if (pageToken) params.set("pageToken", pageToken);
    const response = await youtube(`playlists?${params}`, token) as { items?: YoutubeItem[]; nextPageToken?: string };
    rows.push(...(response.items ?? []));
    pageToken = response.nextPageToken ?? "";
  } while (pageToken);
  return rows.map((item) => ({
    id: typeof item.id === "string" ? item.id : "",
    title: item.snippet?.title ?? "",
    description: "",
    thumbnails: item.snippet?.thumbnails ?? {},
  })).filter((playlist) => playlist.id);
}

async function getPlaylistItems(token: string, playlistId: string): Promise<unknown[]> {
  if (!/^[\w-]{1,100}$/.test(playlistId)) throw Object.assign(new Error("INVALID_INPUT"), { status: 400 });
  const rows: YoutubeItem[] = [];
  let pageToken = "";
  do {
    const params = new URLSearchParams({ part: "snippet,contentDetails", playlistId, maxResults: "50" });
    if (pageToken) params.set("pageToken", pageToken);
    const response = await youtube(`playlistItems?${params}`, token) as { items?: YoutubeItem[]; nextPageToken?: string };
    rows.push(...(response.items ?? []));
    pageToken = response.nextPageToken ?? "";
  } while (pageToken);
  const ids = rows.map((item) => item.contentDetails?.videoId ?? item.snippet?.resourceId?.videoId ?? "").filter(Boolean);
  return getVideoDetails(token, ids);
}

// ✅ NEW: Return one bounded page of top-level comments for the active video.
async function getVideoComments(token: string, videoId: string, pageToken: string): Promise<{
  comments: Array<{
    id: string;
    authorName: string;
    avatarUrl?: string;
    text: string;
    publishedAt: string;
    likeCount: number;
  }>;
  nextPageToken?: string;
}> {
  const params = new URLSearchParams({ part: "snippet", videoId, maxResults: "20", textFormat: "plainText" });
  if (pageToken) params.set("pageToken", pageToken);
  const response = await youtube(`commentThreads?${params}`, token) as {
    items?: Array<{ id?: string; snippet?: { topLevelComment?: YoutubeItem["topLevelComment"] } }>;
    nextPageToken?: string;
  };
  return {
    comments: (response.items ?? []).flatMap((item) => {
      const comment = item.snippet?.topLevelComment;
      const snippet = comment?.snippet;
      if (!item.id || !snippet) return [];
      return [{
        id: item.id,
        authorName: snippet.authorDisplayName ?? "YouTube user",
        avatarUrl: snippet.authorProfileImageUrl,
        text: snippet.textDisplay ?? "",
        publishedAt: snippet.publishedAt ?? "",
        likeCount: Number.isSafeInteger(snippet.likeCount) ? snippet.likeCount ?? 0 : 0,
      }];
    }),
    nextPageToken: response.nextPageToken,
  };
}

async function rateVideo(token: string, videoId: string, rating: "like" | "none"): Promise<void> {
  const params = new URLSearchParams({ id: videoId, rating });
  await youtube(`videos/rate?${params}`, token, { method: "POST" });
}

async function revoke(refreshToken: string): Promise<void> {
  const response = await fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ token: refreshToken }),
  });
  if (!response.ok) throw new Error("Google could not revoke access. Try again.");
}

export default async function handler(request: Request): Promise<Response> {
  if (request.method !== "GET" && request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  try {
    const url = new URL(request.url);
    const route = url.pathname.split("/").filter(Boolean).pop() ?? "";
    const sealed = parseCookies(request)[COOKIE_NAME];
    if (!sealed) return route === "session"
      ? json({ connected: false })
      : json({ error: "RECONNECT_REQUIRED" }, 401);
    let session: { refreshToken?: string };
    try {
      session = JSON.parse(unseal(sealed)) as { refreshToken?: string };
    } catch {
      return route === "session"
        ? json({ connected: false }, 200, { "set-cookie": clearCookie(COOKIE_NAME) })
        : json({ error: "RECONNECT_REQUIRED" }, 401, { "set-cookie": clearCookie(COOKIE_NAME) });
    }
    if (!session.refreshToken) return json({ error: "RECONNECT_REQUIRED" }, 401);

    if (route === "disconnect" && request.method === "POST") {
      await revoke(session.refreshToken);
      return json({ ok: true }, 200, cookieHeaders(clearCookie(COOKIE_NAME)));
    }

    const token = await exchangeRefreshToken(session.refreshToken);
    if (route === "session") return json({ connected: true });
    if (route === "rate") {
      if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
      let body: { id?: string; rating?: string };
      try {
        body = await request.json() as { id?: string; rating?: string };
      } catch {
        return json({ error: "Invalid rating request." }, 400);
      }
      if (!body || typeof body.id !== "string" || !/^[\w-]{11}$/.test(body.id)
        || (body.rating !== "like" && body.rating !== "none")) {
        return json({ error: "Invalid rating request." }, 400);
      }
      await rateVideo(token, body.id, body.rating);
      return json({ ok: true, rating: body.rating });
    }
    if (request.method !== "GET") return json({ error: "Method not allowed." }, 405);
    if (route === "liked") {
      const result = await getLiked(token);
      return json(result.videos, 200, { "x-SongKart-skipped": String(result.skipped) });
    }
    if (route === "playlists") return json(await getPlaylists(token));
    if (route === "playlist-items") {
      const playlistId = url.searchParams.get("id") ?? "";
      return json(await getPlaylistItems(token, playlistId));
    }
    if (route === "comments") {
      const videoId = url.searchParams.get("videoId") ?? "";
      const pageToken = url.searchParams.get("pageToken") ?? "";
      if (!/^[\w-]{11}$/.test(videoId) || pageToken.length > 2048) {
        return json({ error: "Invalid comments request." }, 400);
      }
      return json(await getVideoComments(token, videoId, pageToken));
    }
    if (route === "search") {
      const query = url.searchParams.get("q")?.trim() ?? "";
      if (query.length < 1 || query.length > 100) return json({ error: "Enter a search term under 100 characters." }, 400);
      const params = new URLSearchParams({ part: "snippet", type: "video", maxResults: "25", q: query });
      const result = await youtube(`search?${params}`, token) as { items?: YoutubeItem[] };
      const ids = (result.items ?? []).map((item) => typeof item.id === "string" ? item.id : item.id.videoId ?? "").filter(Boolean);
      return json(await getVideoDetails(token, ids));
    }
    if (route === "me") {
      const result = await youtube("channels?part=snippet&mine=true", token) as { items?: Array<{ id: string; snippet?: { title?: string; thumbnails?: Record<string, { url: string }> } }> };
      return json(result.items?.[0] ?? null);
    }
    return json({ error: "Not found." }, 404);
  } catch (error) {
    if (error instanceof Error && error.message === "RECONNECT_REQUIRED") {
      return json({ error: "RECONNECT_REQUIRED" }, 401, { "set-cookie": clearCookie(COOKIE_NAME) });
    }
    const status = typeof error === "object" && error !== null && "status" in error ? Number(error.status) : 500;
    const message = error instanceof Error ? error.message : "Unexpected API error.";
    if (message === "COMMENTS_DISABLED" || message === "YOUTUBE_PERMISSION_REQUIRED") {
      return json({ error: message }, status >= 400 && status < 600 ? status : 403);
    }
    if (status === 401) return json({ error: "RECONNECT_REQUIRED" }, 401, { "set-cookie": clearCookie(COOKIE_NAME) });
    return json({ error: message }, status >= 400 && status < 600 ? status : 500);
  }
}

export const config = { path: "/api/*" };
