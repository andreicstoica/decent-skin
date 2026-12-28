import { afterEach, describe, expect, test, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { formatReadyIn, heatUpLabel, useTimeToReady } from "../src/api/useTimeToReady.ts";
import { pushTimeToReady, resetTelemetryStore, useTelemetrySelector } from "../src/api/telemetryStore.ts";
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

describe("holding temperature", () => {
  afterEach(() => resetTelemetryStore());

  const label = (status: string, currentTemp: number, targetTemp = 88) => {
    pushTimeToReady({ status, currentTemp, targetTemp, remainingTimeMs: status === "heating" ? 20_000 : null });
    const { result, unmount } = renderHook(() => useTelemetrySelector((t) => heatUpLabel(t.timeToReady, "idle")));
    unmount();
    return result.current;
  };

  test("small dips after reaching the target do not bring Heating back", () => {
    expect(label("insufficient_data", 87.4)).toBe("Heating");
    expect(label("reached", 88.1)).toBeNull();
    expect(label("insufficient_data", 87.9)).toBeNull();
    expect(label("heating", 86.5)).toBeNull();
    expect(label("reached", 88)).toBeNull();
    expect(label("insufficient_data", 87.8)).toBeNull();
  });

  test("a real drop or a new target shows heating again", () => {
    label("reached", 88);
    expect(label("insufficient_data", 85.9)).toBe("Heating");
    expect(label("heating", 87)).toBe("Ready in 0:20");
    label("reached", 88);
    expect(label("insufficient_data", 88, 89)).toBe("Heating");
  });
});

describe("countdown", () => {
  afterEach(() => resetTelemetryStore());

  const left = (seconds: number | null, currentTemp: number, targetTemp = 88) => {
    pushTimeToReady({ status: seconds === null ? "insufficient_data" : "heating", currentTemp, targetTemp, remainingTimeMs: seconds === null ? null : seconds * 1000 });
    const { result, unmount } = renderHook(() => useTelemetrySelector((t) => heatUpLabel(t.timeToReady, "idle")));
    unmount();
    return result.current;
  };

  test("never goes back up while the group warms", () => {
    expect([left(30, 80), left(10, 84), left(20, 85), left(null, 85.1), left(10, 85.5), left(30, 85.4)])
      .toEqual(["Ready in 0:30", "Ready in 0:10", "Ready in 0:10", "Ready in 0:10", "Ready in 0:10", "Ready in 0:10"]);
  });

  test("an estimate that has run out becomes Heating", () => {
    vi.useFakeTimers();
    left(10, 86);
    vi.advanceTimersByTime(9_000);
    expect(left(30, 86.5)).toBe("Ready in 0:10");
    vi.advanceTimersByTime(9_000);
    left(30, 87);
    vi.advanceTimersByTime(3_000);
    expect(left(30, 87.2)).toBe("Heating");
  });

  test("the last degrees go countdown, temperature, ready, and never back", () => {
    vi.useFakeTimers();
    expect(left(20, 86)).toBe("Ready in 0:20");
    const waits = (seconds: number, temperature: number) => {
      let shown: string | null = null;
      for (let i = 0; i < seconds; i++) {
        vi.advanceTimersByTime(1_000);
        shown = left(null, temperature);
      }
      return shown;
    };
    expect(waits(20, 86.8)).toBe("Ready in 0:20");
    expect(waits(11, 87.2)).toBe("Heating");
    expect(left(10, 87.3)).toBe("Heating");
    expect(left(5, 87.4)).toBe("Heating");
    expect(left(5, 87.6)).toBeNull();
    expect(left(5, 87.4)).toBeNull();
  });

  test("the plugin's 5 s floor is not shown as a countdown", () => {
    expect([left(10, 86), left(5, 87)]).toEqual(["Ready in 0:10", "Heating"]);
  });

  test("starts over after heating stalls", () => {
    left(10, 86);
    pushTimeToReady({ status: "not_heating", currentTemp: 86, targetTemp: 88, remainingTimeMs: null });
    expect(left(40, 86.2)).toBe("Ready in 0:40");
  });

  test("starts over after a real drop or a new target", () => {
    left(10, 86);
    expect(left(40, 83.5)).toBe("Ready in 0:40");
    left(10, 86);
    expect(left(30, 86, 92)).toBe("Ready in 0:30");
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
