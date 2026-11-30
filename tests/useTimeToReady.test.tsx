import { afterEach, describe, expect, test, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { formatReadyIn, heatUpLabel, useTimeToReady } from "../src/api/useTimeToReady.ts";
import { fakeSockets } from "./support/gateway.ts";

afterEach(() => vi.useRealTimers());

describe("heat-up label", () => {
  test("formats the estimate as m:ss", () => {
    expect(formatReadyIn(120_000)).toBe("2:00");
    expect(formatReadyIn(5_999)).toBe("0:06");
    expect(formatReadyIn(0)).toBeNull();
    expect(formatReadyIn(null)).toBeNull();
  });

  test("a warming DE1 reports idle, and still shows the countdown", () => {
    expect(heatUpLabel({ status: "heating", remainingTimeMs: 90_000 }, "idle")).toBe("Ready in 1:30");
  });

  test("shows Heating before the plugin has an estimate", () => {
    expect(heatUpLabel({ status: "insufficient_data", remainingTimeMs: null }, "idle")).toBe("Heating");
    expect(heatUpLabel({ status: "heating", remainingTimeMs: null }, "idle")).toBe("Heating");
  });

  test("falls back to the normal label once at temperature or not heating", () => {
    expect(heatUpLabel({ status: "reached", remainingTimeMs: 0 }, "idle")).toBeNull();
    expect(heatUpLabel({ status: "not_heating", remainingTimeMs: null }, "idle")).toBeNull();
    expect(heatUpLabel(null, "idle")).toBeNull();
  });

  test("ignores frames while asleep or brewing", () => {
    expect(heatUpLabel({ status: "insufficient_data", remainingTimeMs: null }, "sleeping")).toBeNull();
    expect(heatUpLabel({ status: "heating", remainingTimeMs: 60_000 }, "espresso")).toBeNull();
  });
});

describe("useTimeToReady", () => {
  test("drops the last frame after 10 seconds of silence", async () => {
    vi.useFakeTimers();
    const sockets = fakeSockets();
    const { result } = renderHook(() => useTimeToReady());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
      sockets.push("/plugins/time-to-ready.reaplugin/timeToReady", { status: "heating", remainingTimeMs: 60_000 });
    });
    expect(result.current?.status).toBe("heating");

    act(() => vi.advanceTimersByTime(10_001));
    expect(result.current).toBeNull();
  });
});
