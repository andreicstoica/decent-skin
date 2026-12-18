import { describe, expect, test } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useShotFinished } from "../src/api/useShotFinished.ts";
import { fakeGateway, fakeSockets, queryWrapper } from "./support/gateway.ts";

const frame = (seconds: number, substate: string) => ({
  machine: { timestamp: new Date(Date.UTC(2026, 10, 29, 10, 0, seconds)).toISOString(), state: { substate } },
});
const shotLasting = (seconds: number) => ({
  id: "shot-1",
  measurements: [frame(0, "preinfusion"), frame(seconds, "pouring"), frame(seconds + 2, "pouringDone")],
});

async function finishShot(minShotSeconds: number, configure: (gw: ReturnType<typeof fakeGateway>) => void) {
  const gw = fakeGateway();
  configure(gw);
  const sockets = fakeSockets();
  const { result } = renderHook(() => useShotFinished(null, minShotSeconds), { wrapper: queryWrapper() });
  await act(async () => {
    await Promise.resolve();
    sockets.push("/machine/shotState", { event: "state", state: "finished", shotId: "shot-1", scaleConnected: true, scaleLost: false, machineHasAutonomousSAW: false, timestamp: "" });
  });
  return { gw, result };
}

describe("useShotFinished", () => {
  test("deletes a short shot and skips the rating screen", async () => {
    const { gw, result } = await finishShot(5, (gw) => {
      gw.on("GET /shots/shot-1", () => ({ json: shotLasting(3) }));
      gw.on("DELETE /shots/shot-1", () => ({ json: {} }));
    });
    await waitFor(() => expect(gw.calls).toContain("DELETE /shots/shot-1"));
    expect(result.current.finishedId).toBeNull();
  });

  test("rates a shot longer than the threshold and keeps it", async () => {
    const { gw, result } = await finishShot(5, (gw) => gw.on("GET /shots/shot-1", () => ({ json: shotLasting(28) })));
    await waitFor(() => expect(result.current.finishedId).toBe("shot-1"));
    expect(gw.calls).not.toContain("DELETE /shots/shot-1");
  });

  test("a threshold of 0 keeps every stored shot", async () => {
    const { gw, result } = await finishShot(0, (gw) => gw.on("GET /shots/shot-1", () => ({ json: shotLasting(3) })));
    await waitFor(() => expect(result.current.finishedId).toBe("shot-1"));
    expect(gw.calls).not.toContain("DELETE /shots/shot-1");
  });

  test("a cleaning pull Decaid never saves opens no rating screen", async () => {
    const { gw, result } = await finishShot(5, () => {});
    await waitFor(() => expect(gw.calls.filter((c) => c === "GET /shots/shot-1")).toHaveLength(4), { timeout: 4000 });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(result.current.finishedId).toBeNull();
    expect(gw.calls).not.toContain("DELETE /shots/shot-1");
  });

  test("rates a shot Decaid saves just after the finished event", async () => {
    let reads = 0;
    const { result } = await finishShot(5, (gw) =>
      gw.on("GET /shots/shot-1", () => (++reads < 2 ? { status: 404 } : { json: shotLasting(28) })),
    );
    await waitFor(() => expect(result.current.finishedId).toBe("shot-1"), { timeout: 2000 });
  });

  test("keeps and rates the shot when its record cannot be read", async () => {
    const { gw, result } = await finishShot(5, (gw) => gw.on("GET /shots/shot-1", () => ({ status: 500 })));
    await waitFor(() => expect(result.current.finishedId).toBe("shot-1"));
    expect(gw.calls).not.toContain("DELETE /shots/shot-1");
  });

  test("rates the shot when the delete fails, since it is still logged", async () => {
    const { result } = await finishShot(5, (gw) => {
      gw.on("GET /shots/shot-1", () => ({ json: shotLasting(3) }));
      gw.on("DELETE /shots/shot-1", () => ({ status: 500 }));
    });
    await waitFor(() => expect(result.current.finishedId).toBe("shot-1"));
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

  test("recovers fallback /shots/latest detection after shotState disconnects mid-pull", async () => {
    const gw = fakeGateway();
    let latestId = "shot-0";
    gw.on("GET /shots/latest", () => ({ json: { id: latestId } }));
    gw.on("GET /shots/shot-2", () => ({ json: { ...shotLasting(28), id: "shot-2" } }));
    const sockets = fakeSockets();
    const snap = (substate: "idle" | "pouring") => ({
      timestamp: "2026-11-29T10:00:00.000Z",
      state: { state: substate === "idle" ? "idle" as const : "espresso" as const, substate },
      flow: 0, pressure: 0, targetFlow: 0, targetPressure: 0,
      mixTemperature: 92, groupTemperature: 92, targetMixTemperature: 92, targetGroupTemperature: 92,
      profileFrame: 0, steamTemperature: 140,
    });

    const { result, rerender } = renderHook(
      ({ snapshot }) => useShotFinished(snapshot, 5),
      { initialProps: { snapshot: snap("idle") }, wrapper: queryWrapper() },
    );

    // Sequencer reports pouring, then disconnects before sending finished.
    await act(async () => {
      await Promise.resolve();
      sockets.push("/machine/shotState", { event: "state", state: "pouring", shotId: "shot-1", scaleConnected: true, scaleLost: false, machineHasAutonomousSAW: false, timestamp: "" });
      sockets.disconnect("/machine/shotState");
    });

    // Next pull runs in fallback mode (snapshot transitions only).
    rerender({ snapshot: snap("pouring") });
    latestId = "shot-2";
    rerender({ snapshot: snap("idle") });

    await waitFor(() => expect(result.current.finishedId).toBe("shot-2"), { timeout: 2500 });
  });
});
