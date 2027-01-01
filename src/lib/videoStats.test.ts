import { describe, expect, it } from "vitest";
import { mapVideo } from "../../netlify/functions/api";

describe("YouTube video statistics", () => {
  it("maps available like and comment counts to numbers", () => {
    const video = mapVideo({
      id: "video-1",
      statistics: { likeCount: "1234", commentCount: "56" },
    });

    expect(video.likeCount).toBe(1234);
    expect(video.commentCount).toBe(56);
  });

  it("leaves missing or invalid statistics unavailable", () => {
    const video = mapVideo({
      id: "video-2",
      statistics: { likeCount: "1.5", commentCount: "-2" },
    });

    expect(video.likeCount).toBeUndefined();
    expect(video.commentCount).toBeUndefined();
  });
});
