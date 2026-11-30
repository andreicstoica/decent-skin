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

  test("a threshold of 0 keeps every shot without reading it", async () => {
    const { gw, result } = await finishShot(0, () => {});
    await waitFor(() => expect(result.current.finishedId).toBe("shot-1"));
    expect(gw.calls).toEqual([]);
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
});
