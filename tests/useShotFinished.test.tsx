import { describe, expect, test, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useShotFinished } from "../src/api/useShotFinished.ts";
import type { MachineSnapshot } from "../src/api/types.ts";
import { fakeGateway, fakeSockets, queryWrapper } from "./support/gateway.ts";

const frame = (seconds: number, substate: string) => ({
  machine: { timestamp: new Date(Date.UTC(2026, 10, 29, 10, 0, seconds)).toISOString(), state: { substate } },
});
const shotLasting = (seconds: number) => ({
  id: "shot-1",
  measurements: [frame(0, "preinfusion"), frame(seconds, "pouring"), frame(seconds + 2, "pouringDone")],
});
const snap = (substate: "idle" | "pouring"): MachineSnapshot => ({
  timestamp: "2026-11-29T10:00:00.000Z",
  state: { state: substate === "idle" ? "idle" : "espresso", substate },
  flow: 0,
  pressure: 0,
  targetFlow: 0,
  targetPressure: 0,
  mixTemperature: 92,
  groupTemperature: 92,
  targetMixTemperature: 92,
  targetGroupTemperature: 92,
  profileFrame: 0,
  steamTemperature: 140,
});

async function flushMicrotasks(ticks = 6) {
  for (let i = 0; i < ticks; i++) await Promise.resolve();
}

async function finishShot(minShotSeconds: number, configure: (gw: ReturnType<typeof fakeGateway>) => void) {
  const gw = fakeGateway();
  configure(gw);
  const sockets = fakeSockets();
  const { result } = renderHook(() => useShotFinished(null, minShotSeconds), { wrapper: queryWrapper() });
  await act(async () => {
    await Promise.resolve();
    sockets.push("/machine/shotState", { event: "state", state: "finished", shotId: "shot-1", scaleConnected: true, scaleLost: false, machineHasAutonomousSAW: false, timestamp: "" });
    await flushMicrotasks();
  });
  return { gw, result };
}

describe("useShotFinished", () => {
  test("deletes a short shot and skips the rating screen", async () => {
    vi.useFakeTimers();
    try {
      const { gw, result } = await finishShot(5, (gw) => {
        gw.on("GET /shots/shot-1", () => ({ json: shotLasting(3) }));
        gw.on("DELETE /shots/shot-1", () => ({ json: {} }));
      });
      expect(gw.calls).toContain("DELETE /shots/shot-1");
      expect(result.current.finishedId).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  test("rates a shot longer than the threshold and keeps it", async () => {
    vi.useFakeTimers();
    try {
      const { gw, result } = await finishShot(5, (gw) => gw.on("GET /shots/shot-1", () => ({ json: shotLasting(28) })));
      expect(result.current.finishedId).toBe("shot-1");
      expect(gw.calls).not.toContain("DELETE /shots/shot-1");
    } finally {
      vi.useRealTimers();
    }
  });

  test("a threshold of 0 keeps every stored shot", async () => {
    vi.useFakeTimers();
    try {
      const { gw, result } = await finishShot(0, (gw) => gw.on("GET /shots/shot-1", () => ({ json: shotLasting(3) })));
      expect(result.current.finishedId).toBe("shot-1");
      expect(gw.calls).not.toContain("DELETE /shots/shot-1");
    } finally {
      vi.useRealTimers();
    }
  });

  test("a cleaning pull Decaid never saves opens no rating screen", async () => {
    vi.useFakeTimers();
    try {
      const { gw, result } = await finishShot(5, () => {});
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2600);
        await flushMicrotasks();
      });
      expect(gw.calls.filter((c) => c === "GET /shots/shot-1")).toHaveLength(4);
      expect(result.current.finishedId).toBeNull();
      expect(gw.calls).not.toContain("DELETE /shots/shot-1");
    } finally {
      vi.useRealTimers();
    }
  });

  test("rates a shot Decaid saves just after the finished event", async () => {
    vi.useFakeTimers();
    try {
      let reads = 0;
      const { result } = await finishShot(5, (gw) =>
        gw.on("GET /shots/shot-1", () => (++reads < 2 ? { status: 404 } : { json: shotLasting(28) })),
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(350);
        await flushMicrotasks();
      });
      expect(result.current.finishedId).toBe("shot-1");
    } finally {
      vi.useRealTimers();
    }
  });

  test("keeps and rates the shot when its record cannot be read", async () => {
    vi.useFakeTimers();
    try {
      const { gw, result } = await finishShot(5, (gw) => gw.on("GET /shots/shot-1", () => ({ status: 500 })));
      expect(result.current.finishedId).toBe("shot-1");
      expect(gw.calls).not.toContain("DELETE /shots/shot-1");
    } finally {
      vi.useRealTimers();
    }
  });

  test("rates the shot when the delete fails, since it is still logged", async () => {
    vi.useFakeTimers();
    try {
      const { result } = await finishShot(5, (gw) => {
        gw.on("GET /shots/shot-1", () => ({ json: shotLasting(3) }));
        gw.on("DELETE /shots/shot-1", () => ({ status: 500 }));
      });
      expect(result.current.finishedId).toBe("shot-1");
    } finally {
      vi.useRealTimers();
    }
  });

  test("explains a shot Decaid blocked, on the same socket", async () => {
    fakeGateway();
    const sockets = fakeSockets();
    const { result } = renderHook(() => useShotFinished(null, 5), { wrapper: queryWrapper() });
    await act(async () => {
      await Promise.resolve();
      sockets.push("/machine/shotState", { event: "decision", state: "idle", shotId: null, decision: { kind: "abort", reason: "noScale" }, scaleConnected: false, scaleLost: false, machineHasAutonomousSAW: false, timestamp: "" });
    });
    expect(result.current.blocked).toBe("Shot blocked: connect the scale");
    expect(result.current.finishedId).toBeNull();
  });

  test("fallback /shots/latest path rates a saved shot in full gateway mode", async () => {
    vi.useFakeTimers();
    try {
      const gw = fakeGateway();
      let latestId = "shot-0";
      gw.on("GET /shots/latest", () => ({ json: { id: latestId } }));
      gw.on("GET /shots/shot-2", () => ({ json: { ...shotLasting(28), id: "shot-2" } }));
      fakeSockets();

      const { result, rerender } = renderHook(
        ({ snapshot }) => useShotFinished(snapshot, 5),
        { initialProps: { snapshot: snap("idle") }, wrapper: queryWrapper() },
      );

      await act(async () => {
        rerender({ snapshot: snap("pouring") });
        await flushMicrotasks();
      });
      latestId = "shot-2";
      await act(async () => {
        rerender({ snapshot: snap("idle") });
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1250);
        await flushMicrotasks();
      });
      expect(result.current.finishedId).toBe("shot-2");
    } finally {
      vi.useRealTimers();
    }
  });

  test("recovers fallback /shots/latest detection after shotState disconnects mid-pull", async () => {
    vi.useFakeTimers();
    try {
      const gw = fakeGateway();
      let latestId = "shot-0";
      gw.on("GET /shots/latest", () => ({ json: { id: latestId } }));
      gw.on("GET /shots/shot-2", () => ({ json: { ...shotLasting(28), id: "shot-2" } }));
      const sockets = fakeSockets();

      const { result, rerender } = renderHook(
        ({ snapshot }) => useShotFinished(snapshot, 5),
        { initialProps: { snapshot: snap("idle") }, wrapper: queryWrapper() },
      );

      await act(async () => {
        await Promise.resolve();
        sockets.push("/machine/shotState", { event: "state", state: "pouring", shotId: "shot-1", scaleConnected: true, scaleLost: false, machineHasAutonomousSAW: false, timestamp: "" });
        sockets.disconnect("/machine/shotState");
      });

      await act(async () => {
        rerender({ snapshot: snap("pouring") });
        await flushMicrotasks();
      });
      latestId = "shot-2";
      await act(async () => {
        rerender({ snapshot: snap("idle") });
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1250);
        await flushMicrotasks();
      });
      expect(result.current.finishedId).toBe("shot-2");
    } finally {
      vi.useRealTimers();
    }
  });
});
