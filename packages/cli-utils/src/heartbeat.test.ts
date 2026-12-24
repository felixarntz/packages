import { afterEach, describe, expect, it, vi } from "vitest";
import { runWithHeartbeat } from "./heartbeat";
import { logger } from "./logger";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("runWithHeartbeat", () => {
  it("logs heartbeat messages while pending and clears the interval when resolved", async () => {
    vi.useFakeTimers();
    const infoSpy = vi
      .spyOn(logger, "info")
      .mockImplementation(() => undefined);

    const pending = runWithHeartbeat({
      action: () =>
        new Promise<string>((resolve) => {
          setTimeout(() => resolve("done"), 250);
        }),
      heartbeatMessage: "Working...",
      intervalMs: 100,
    });

    await vi.advanceTimersByTimeAsync(250);
    await expect(pending).resolves.toBe("done");
    expect(infoSpy).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(500);
    expect(infoSpy).toHaveBeenCalledTimes(2);
  });

  it("clears the interval when action throws synchronously", async () => {
    vi.useFakeTimers();
    const infoSpy = vi
      .spyOn(logger, "info")
      .mockImplementation(() => undefined);

    await expect(
      runWithHeartbeat({
        action: () => {
          throw new Error("sync failure");
        },
        heartbeatMessage: "Working...",
        intervalMs: 100,
      })
    ).rejects.toThrow("sync failure");

    await vi.advanceTimersByTimeAsync(500);
    expect(infoSpy).not.toHaveBeenCalled();
  });

  it("clears the interval when action rejects asynchronously", async () => {
    vi.useFakeTimers();
    const infoSpy = vi
      .spyOn(logger, "info")
      .mockImplementation(() => undefined);

    await expect(
      runWithHeartbeat({
        action: () => Promise.reject(new Error("async failure")),
        heartbeatMessage: "Working...",
        intervalMs: 100,
      })
    ).rejects.toThrow("async failure");

    await vi.advanceTimersByTimeAsync(500);
    expect(infoSpy).not.toHaveBeenCalled();
  });
});
