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
    expect(label("insufficient_data", 87.9)).toBe("Heating");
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
