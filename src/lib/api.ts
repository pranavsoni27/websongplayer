import { openDB } from "idb";
import type { Playlist, Track } from "../types";

const DB_NAME = "sonora-library";
const STORE = "snapshots";
export const MAX_CACHE_AGE = 30 * 24 * 60 * 60 * 1000;

export function cacheEntryExpired(savedAt: number, now = Date.now()): boolean {
  return !Number.isFinite(savedAt) || savedAt > now || now - savedAt > MAX_CACHE_AGE;
}

async function database() {
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      db.createObjectStore(STORE);
    },
  });
}

export async function readSnapshot<T>(key: string): Promise<T | undefined> {
  const db = await database();
  const snapshot = await db.get(STORE, key) as { savedAt: number; value: T } | undefined;
  if (!snapshot) return undefined;
  if (cacheEntryExpired(snapshot.savedAt)) {
    await db.delete(STORE, key);
    return undefined;
  }
  return snapshot.value;
}

export async function purgeExpiredSnapshots(): Promise<void> {
  const db = await database();
  const transaction = db.transaction(STORE, "readwrite");
  let cursor = await transaction.store.openCursor();
  while (cursor) {
    if (cacheEntryExpired(cursor.value.savedAt)) await cursor.delete();
    cursor = await cursor.continue();
  }
  await transaction.done;
}

export async function saveSnapshot<T>(key: string, value: T): Promise<void> {
  const db = await database();
  await db.put(STORE, { savedAt: Date.now(), value }, key);
}

export async function clearSnapshots(): Promise<void> {
  const db = await database();
  await db.clear(STORE);
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/${path}`, { ...init, credentials: "same-origin" });
  let data: T | { error?: string };
  try {
    data = await response.json() as T | { error?: string };
  } catch {
    throw new Error(`The server returned an invalid response (${response.status}).`);
  }
  if (!response.ok) {
    const message = (data as { error?: string }).error ?? "The request failed.";
    if (message === "RECONNECT_REQUIRED") {
      window.dispatchEvent(new Event("sonora:reconnect"));
      throw new Error("Your Google session expired. Please reconnect.");
    }
    if (message === "QUOTA_EXCEEDED") throw new Error("YouTube API quota reached. Please try again tomorrow.");
    throw new Error(message);
  }
  const unavailable = Number(response.headers.get("x-sonora-skipped") ?? "0");
  if (Number.isFinite(unavailable) && unavailable > 0) {
    window.dispatchEvent(new CustomEvent("sonora:unavailable", { detail: unavailable }));
  }
  return data as T;
}

export async function getCached<T>(key: string): Promise<T | undefined> {
  return readSnapshot<T>(key);
}

export async function getTracks(): Promise<Track[]> {
  return api<Track[]>("liked");
}

export async function getPlaylists(): Promise<Playlist[]> {
  return api<Playlist[]>("playlists");
}

export function artistFromChannel(channelTitle: string): string {
  return channelTitle.replace(/\s+-\s+Topic$/i, "").trim();
}

export function parseDuration(value: string): number {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(value);
  if (!match) return 0;
  return Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
}

export function formatTime(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return "0:00";
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.floor(totalSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

export function thumbnailUrl(track: Track | Playlist): string {
  const thumbnails = track.thumbnails;
  return thumbnails.maxres?.url ?? thumbnails.high?.url ?? thumbnails.medium?.url ?? thumbnails.default?.url ?? "";
}
