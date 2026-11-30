import { afterEach, describe, expect, test, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useHeartbeat, useSavePresenceSettings } from "../src/api/usePresence.ts";
import { fakeGateway, queryWrapper } from "./support/gateway.ts";

afterEach(() => {
  vi.useRealTimers();
});

describe("useHeartbeat", () => {
  test("signals presence once on mount", () => {
    vi.useFakeTimers();
    const gw = fakeGateway();
    renderHook(() => useHeartbeat(false));
    expect(gw.calls).toEqual(["POST /machine/heartbeat"]);
  });

  test("an idle page sends nothing after mount, so the machine can still auto-sleep", () => {
    vi.useFakeTimers();
    const gw = fakeGateway();
    renderHook(() => useHeartbeat(false));
    // A tablet left open overnight with no taps.
    vi.advanceTimersByTime(12 * 60 * 60 * 1000);
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    act(() => window.dispatchEvent(new Event("focus")));
    expect(gw.calls).toEqual(["POST /machine/heartbeat"]);
  });

  test("throttles interaction to once per 60 seconds", () => {
    vi.useFakeTimers();
    const gw = fakeGateway();
    renderHook(() => useHeartbeat(false));
    expect(gw.calls).toEqual(["POST /machine/heartbeat"]);

    act(() => document.dispatchEvent(new Event("pointerdown")));
    act(() => document.dispatchEvent(new Event("keydown")));
    expect(gw.calls).toEqual(["POST /machine/heartbeat"]);

    vi.advanceTimersByTime(60_000);
    act(() => document.dispatchEvent(new Event("pointerdown")));
    expect(gw.calls).toEqual(["POST /machine/heartbeat", "POST /machine/heartbeat"]);
  });

  test("never sends while the document is hidden", () => {
    vi.useFakeTimers();
    const gw = fakeGateway();
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    renderHook(() => useHeartbeat(false));
    expect(gw.calls).toEqual([]);
    act(() => document.dispatchEvent(new Event("pointerdown")));
    expect(gw.calls).toEqual([]);
    hidden.mockRestore();
  });

  test("never sends while the machine is asleep", () => {
    vi.useFakeTimers();
    const gw = fakeGateway();
    renderHook(() => useHeartbeat(true));
    expect(gw.calls).toEqual([]);
    act(() => document.dispatchEvent(new Event("pointerdown")));
    expect(gw.calls).toEqual([]);
  });
});

describe("useSavePresenceSettings", () => {
  test("sends only the changed field, never echoing wake schedules", async () => {
    const gw = fakeGateway();
    gw.on("GET /presence/settings", () => ({ json: { userPresenceEnabled: true, sleepTimeoutMinutes: 30, schedules: [{ id: "a" }] } }));
    let saved: unknown;
    gw.on("POST /presence/settings", (body) => {
      saved = body;
      return { json: {} };
    });
    const { result } = renderHook(() => useSavePresenceSettings(), { wrapper: queryWrapper() });
    await act(async () => {
      await result.current.mutateAsync({ sleepTimeoutMinutes: 45 });
    });
    expect(saved).toEqual({ sleepTimeoutMinutes: 45 });
  });
});
