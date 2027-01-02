import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Track } from "../types";
import { cacheEntryExpired } from "./api";
import { clearAppError, reportAppError } from "./errors";

export type PlayerController = {
  loadVideoById: (id: string) => void;
  cueVideoById: (id: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (volume: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlaybackRate: () => number;
  setPlaybackRate: (rate: number) => void;
};

type PlayerState = {
  queue: Track[];
  history: Track[];
  currentIndex: number;
  savedAt: number;
  isPlaying: boolean;
  isReady: boolean;
  shouldPlay: boolean;
  loadedTrackId: string;
  mode: "song" | "video";
  shuffle: boolean;
  repeat: "off" | "all" | "one";
  playbackRate: number;
  controller: PlayerController | null;
  error: string;
  setController: (controller: PlayerController | null) => void;
  setReady: (ready: boolean) => void;
  setPlaying: (playing: boolean) => void;
  setError: (error: string) => void;
  add: (track: Track) => void;
  playNext: (track: Track) => void;
  move: (from: number, to: number) => void;
  stop: () => void;
  setPlaybackRate: (rate: number) => void;
  playNow: (track: Track, list?: Track[]) => void;
  toggle: () => void;
  next: () => void;
  skipUnavailable: () => void;
  previous: () => void;
  setMode: (mode: "song" | "video") => void;
  setShuffle: (shuffle: boolean) => void;
  cycleRepeat: () => void;
  remove: (id: string) => void;
  clear: () => void;
};

export function shuffled<T>(items: T[], random = Math.random): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const target = Math.floor(random() * (index + 1));
    [result[index], result[target]] = [result[target], result[index]];
  }
  return result;
}

export const usePlayer = create<PlayerState>()(persist((set, get) => ({
  queue: [],
  history: [],
  currentIndex: -1,
  savedAt: 0,
  isPlaying: false,
  isReady: false,
  shouldPlay: false,
  loadedTrackId: "",
  mode: "song",
  shuffle: false,
  repeat: "off",
  playbackRate: 1,
  controller: null,
  error: "",
  setController: (controller) => set(controller
    ? { controller, isReady: true }
    : { controller: null, isReady: false, isPlaying: false, shouldPlay: false, loadedTrackId: "" }),
  setReady: (isReady) => set({ isReady }),
  setPlaying: (isPlaying) => set({ isPlaying, shouldPlay: false }),
  setError: (error) => {
    if (error) reportAppError("player", error);
    else clearAppError("player");
    set({ error });
  },
  add: (track) => set((state) => ({
    queue: state.queue.some((item) => item.id === track.id) ? state.queue : [...state.queue, track],
  })),
  playNext: (track) => set((state) => {
    const currentId = state.queue[state.currentIndex]?.id;
    if (currentId === track.id) return state;
    const withoutTrack = state.queue.filter((item) => item.id !== track.id);
    const currentIndexAfterRemove = currentId
      ? withoutTrack.findIndex((item) => item.id === currentId)
      : -1;
    const insertAt = currentIndexAfterRemove >= 0 ? currentIndexAfterRemove + 1 : 0;
    const queue = [...withoutTrack];
    queue.splice(Math.min(insertAt, queue.length), 0, track);
    return {
      queue,
      currentIndex: currentId ? queue.findIndex((item) => item.id === currentId) : -1,
    };
  }),
  move: (from, to) => set((state) => {
    if (from < 0 || from >= state.queue.length || to < 0 || to >= state.queue.length || from === to) return state;
    const queue = [...state.queue];
    const [item] = queue.splice(from, 1);
    queue.splice(to, 0, item);
    const currentId = state.queue[state.currentIndex]?.id;
    return { queue, currentIndex: currentId ? queue.findIndex((track) => track.id === currentId) : -1 };
  }),
  stop: () => {
    get().controller?.stopVideo();
    set({ isPlaying: false, shouldPlay: false });
  },
  setPlaybackRate: (playbackRate) => {
    get().controller?.setPlaybackRate(playbackRate);
    set({ playbackRate });
  },
  playNow: (track, list) => {
    const queue = list?.length ? list : get().queue;
    const found = queue.findIndex((item) => item.id === track.id);
    const nextQueue = found >= 0 ? queue : [track, ...queue];
    set({
      queue: nextQueue,
      history: [track, ...get().history.filter((item) => item.id !== track.id)].slice(0, 20),
      currentIndex: found >= 0 ? found : 0,
      shouldPlay: true,
      error: "",
    });
  },
  toggle: () => {
    const { controller, isPlaying, currentIndex, queue } = get();
    if (currentIndex < 0 || !queue[currentIndex]) return;
    if (isPlaying) {
      controller?.pauseVideo();
      set({ isPlaying: false, shouldPlay: false });
    } else {
      controller?.playVideo();
      set({ shouldPlay: true, error: "" });
    }
  },
  next: () => {
    const { queue, currentIndex, repeat, shuffle, controller } = get();
    if (currentIndex < 0 || queue.length === 0) {
      controller?.pauseVideo();
      set({ isPlaying: false, shouldPlay: false });
      return;
    }
    if (repeat === "one") {
      controller?.seekTo(0, true);
      controller?.playVideo();
      return;
    }
    if (shuffle && queue.length > 1) {
      const candidates = queue.map((_, index) => index).filter((index) => index !== currentIndex);
      const index = candidates[Math.floor(Math.random() * candidates.length)];
      const track = queue[index];
      set({
        currentIndex: index,
        history: [track, ...get().history.filter((item) => item.id !== track.id)].slice(0, 20),
        shouldPlay: true,
        error: "",
      });
      return;
    }
    if (currentIndex + 1 < queue.length) {
      const track = queue[currentIndex + 1];
      set({
        currentIndex: currentIndex + 1,
        history: [track, ...get().history.filter((item) => item.id !== track.id)].slice(0, 20),
        shouldPlay: true,
        error: "",
      });
      return;
    }
    if (repeat === "all") {
      const track = queue[0];
      set({
        currentIndex: 0,
        history: [track, ...get().history.filter((item) => item.id !== track.id)].slice(0, 20),
        shouldPlay: true,
        error: "",
      });
    }
    else {
      controller?.pauseVideo();
      set({ isPlaying: false, shouldPlay: false });
    }
  },
  skipUnavailable: () => set((state) => {
    if (state.currentIndex < 0 || state.queue.length < 2) {
      return { isPlaying: false, shouldPlay: false };
    }
    let nextIndex = -1;
    if (state.shuffle) {
      const candidates = state.queue.map((_, index) => index).filter((index) => index !== state.currentIndex);
      nextIndex = candidates[Math.floor(Math.random() * candidates.length)] ?? -1;
    } else if (state.currentIndex + 1 < state.queue.length) {
      nextIndex = state.currentIndex + 1;
    } else if (state.repeat === "all") {
      nextIndex = 0;
    }
    if (nextIndex < 0) return { isPlaying: false, shouldPlay: false };
    const track = state.queue[nextIndex];
    return {
      currentIndex: nextIndex,
      history: [track, ...state.history.filter((item) => item.id !== track.id)].slice(0, 20),
      shouldPlay: true,
      error: "",
    };
  }),
  previous: () => {
    const { currentIndex, controller } = get();
    if (currentIndex < 0) return;
    if (controller && controller.getCurrentTime() > 3) {
      controller.seekTo(0, true);
      return;
    }
    if (currentIndex === 0) {
      controller?.seekTo(0, true);
      controller?.playVideo();
      return;
    }
    const index = Math.max(0, currentIndex - 1);
    const track = get().queue[index];
    set({
      currentIndex: index,
      history: [track, ...get().history.filter((item) => item.id !== track.id)].slice(0, 20),
      shouldPlay: true,
      error: "",
    });
  },
  setMode: (mode) => set({ mode }),
  setShuffle: (shuffle) => set({ shuffle }),
  cycleRepeat: () => set((state) => ({
    repeat: state.repeat === "off" ? "all" : state.repeat === "all" ? "one" : "off",
  })),
  remove: (id) => set((state) => {
    const index = state.queue.findIndex((track) => track.id === id);
    if (index < 0) return state;
    const queue = state.queue.filter((track) => track.id !== id);
    const currentIndex = index < state.currentIndex ? state.currentIndex - 1
      : index === state.currentIndex ? Math.min(index, queue.length - 1)
        : state.currentIndex;
    return { queue, currentIndex, shouldPlay: index === state.currentIndex && currentIndex >= 0 };
  }),
  clear: () => {
    get().controller?.pauseVideo();
    get().setError("");
    set({ queue: [], currentIndex: -1, isPlaying: false, shouldPlay: false, loadedTrackId: "", error: "" });
  },
}), {
  name: "SongKart-player",
  partialize: (state) => ({
    queue: state.queue,
    history: state.history,
    currentIndex: state.currentIndex,
    savedAt: Date.now(),
    mode: state.mode,
    shuffle: state.shuffle,
    repeat: state.repeat,
    playbackRate: state.playbackRate,
  }),
  onRehydrateStorage: () => (state) => {
    if (state && (state.queue.length || state.history.length) && cacheEntryExpired(state.savedAt)) {
      state.clear();
      return;
    }
    if (state && (state.currentIndex < 0 || !state.queue[state.currentIndex])) {
      state.currentIndex = -1;
    }
  },
}));
