import { afterEach, describe, expect, it } from "vitest";
import { clearAppError, reportAppError, useAppErrors } from "./errors";

afterEach(() => useAppErrors.getState().clearAll());

describe("app error notices", () => {
  it("keeps notices active until explicitly cleared and replaces them by source", () => {
    reportAppError("api:liked", "The request failed.");
    reportAppError("api:liked", "Try again later.");
    reportAppError("player", "The video is unavailable.");

    expect(useAppErrors.getState().notices).toEqual([
      { id: "api:liked", message: "Try again later." },
      { id: "player", message: "The video is unavailable." },
    ]);

    clearAppError("api:liked");
    expect(useAppErrors.getState().notices).toEqual([
      { id: "player", message: "The video is unavailable." },
    ]);
  });
});
