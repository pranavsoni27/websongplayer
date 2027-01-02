import { describe, expect, it } from "vitest";
import { cacheEntryExpired, formatCount, formatTime, parseDuration, MAX_CACHE_AGE } from "./api";
import { shuffled, usePlayer } from "./player";
import type { Track } from "../types";

const sample: Track = {
  id: "track-1",
  title: "Test track",
  channelTitle: "Test Artist",
  channelId: "channel-1",
  publishedAt: "",
  duration: "PT3M",
  categoryId: "10",
  embeddable: true,
  thumbnails: {},
};

describe("duration parsing", () => {
  it("parses ISO 8601 durations with optional units", () => {
    expect(parseDuration("PT1H2M3S")).toBe(3723);
    expect(parseDuration("PT4M")).toBe(240);
    expect(parseDuration("PT0S")).toBe(0);
    expect(parseDuration("invalid")).toBe(0);
  });

  describe("API cache age", () => {
    it("expires metadata after 30 days and rejects invalid timestamps", () => {
      const now = 2_000_000_000_000;
      expect(cacheEntryExpired(now - MAX_CACHE_AGE + 1, now)).toBe(false);
      expect(cacheEntryExpired(now - MAX_CACHE_AGE - 1, now)).toBe(true);
      expect(cacheEntryExpired(Number.NaN, now)).toBe(true);
      expect(cacheEntryExpired(now + 1, now)).toBe(true);
    });
  });

  it("formats elapsed time", () => {
    expect(formatTime(3723)).toBe("62:03");
    expect(formatTime(-1)).toBe("0:00");
  });
});

describe("YouTube engagement counts", () => {
  it("uses the requested compact count format", () => {
    expect(formatCount(950)).toBe("950");
    expect(formatCount(1200)).toBe("1.2K");
    expect(formatCount(3_400_000)).toBe("3.4M");
    expect(formatCount(1_100_000_000)).toBe("1.1B");
  });
});

describe("queue shuffle", () => {
  it("keeps every item while allowing reproducible reordering", () => {
    const items = [1, 2, 3, 4];
    const result = shuffled(items, () => 0);
    expect(result).toEqual([2, 3, 4, 1]);
    expect([...result].sort()).toEqual(items);
    expect(items).toEqual([1, 2, 3, 4]);
  });
});

describe("queue playback", () => {
  it("defers video loading to the player component", () => {
    let loadedTrackId = "";
    usePlayer.setState({
      queue: [],
      history: [],
      currentIndex: -1,
      loadedTrackId: "",
      isReady: true,
      shouldPlay: false,
      controller: {
        loadVideoById: (id) => { loadedTrackId = id; },
        cueVideoById: () => undefined,
        playVideo: () => undefined,
        pauseVideo: () => undefined,
        stopVideo: () => undefined,
        seekTo: () => undefined,
        setVolume: () => undefined,
        getCurrentTime: () => 0,
        getDuration: () => 0,
        getPlaybackRate: () => 1,
        setPlaybackRate: () => undefined,
      },
    });

    usePlayer.getState().playNow(sample, [sample]);

    expect(loadedTrackId).toBe("");
    expect(usePlayer.getState().shouldPlay).toBe(true);
  });

  it("records tracks in a deduplicated recent-played list", () => {
    usePlayer.setState({ queue: [], history: [], currentIndex: -1, controller: null });
    usePlayer.getState().playNow(sample, [sample]);
    usePlayer.getState().playNow({ ...sample, id: "track-2" }, [{ ...sample, id: "track-2" }, sample]);
    usePlayer.getState().playNow(sample, [sample, { ...sample, id: "track-2" }]);
    expect(usePlayer.getState().history.map((track) => track.id)).toEqual(["track-1", "track-2"]);
  });

  it("wraps at the end when repeat-all is active", () => {
    usePlayer.setState({ queue: [sample, { ...sample, id: "track-2" }], currentIndex: 1, repeat: "all" });
    usePlayer.getState().next();
    expect(usePlayer.getState().currentIndex).toBe(0);
    expect(usePlayer.getState().shouldPlay).toBe(true);
  });

  it("advances to the next liked track when the current one ends", () => {
    usePlayer.setState({ queue: [sample, { ...sample, id: "track-2" }], currentIndex: 0, repeat: "off" });
    usePlayer.getState().next();
    expect(usePlayer.getState().currentIndex).toBe(1);
    expect(usePlayer.getState().shouldPlay).toBe(true);
  });

  it("skips an unavailable track even when repeat-one is selected", () => {
    usePlayer.setState({ queue: [sample, { ...sample, id: "track-2" }], currentIndex: 0, repeat: "one" });
    usePlayer.getState().skipUnavailable();
    expect(usePlayer.getState().currentIndex).toBe(1);
    expect(usePlayer.getState().shouldPlay).toBe(true);
  });

  it("restarts the first track when previous is pressed near its beginning", () => {
    let seekedTo = -1;
    usePlayer.setState({
      queue: [sample],
      currentIndex: 0,
      controller: {
        loadVideoById: () => undefined,
        cueVideoById: () => undefined,
        playVideo: () => undefined,
        pauseVideo: () => undefined,
        seekTo: (seconds) => { seekedTo = seconds; },
        setVolume: () => undefined,
        getCurrentTime: () => 1,
        getDuration: () => 180,
        getPlaybackRate: () => 1,
        setPlaybackRate: () => undefined,
        stopVideo: () => undefined,
      },
    });
    usePlayer.getState().previous();
    expect(seekedTo).toBe(0);
  });

  it("inserts a track next and reorders without changing the current track", () => {
    const second = { ...sample, id: "track-2" };
    const third = { ...sample, id: "track-3" };
    usePlayer.setState({ queue: [sample, second, third], currentIndex: 0 });
    usePlayer.getState().playNext(third);
    expect(usePlayer.getState().queue.map((track) => track.id)).toEqual(["track-1", "track-3", "track-2"]);
    usePlayer.getState().move(2, 0);
    expect(usePlayer.getState().queue.map((track) => track.id)).toEqual(["track-2", "track-1", "track-3"]);
    expect(usePlayer.getState().queue[usePlayer.getState().currentIndex].id).toBe("track-1");
  });

  it("stops the current video and preserves the queue", () => {
    let stopped = false;
    usePlayer.setState({
      queue: [sample],
      currentIndex: 0,
      isPlaying: true,
      controller: {
        loadVideoById: () => undefined,
        cueVideoById: () => undefined,
        playVideo: () => undefined,
        pauseVideo: () => undefined,
        stopVideo: () => { stopped = true; },
        seekTo: () => undefined,
        setVolume: () => undefined,
        getCurrentTime: () => 0,
        getDuration: () => 180,
        getPlaybackRate: () => 1,
        setPlaybackRate: () => undefined,
      },
    });
    usePlayer.getState().stop();
    expect(stopped).toBe(true);
    expect(usePlayer.getState().isPlaying).toBe(false);
    expect(usePlayer.getState().queue).toHaveLength(1);
  });
});
