import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { BrewView } from "../src/views/BrewView.tsx";
import type { MachineSnapshot, MachineState, MachineSubstate } from "../src/api/types.ts";
import { fakeGateway, fakeSockets, queryWrapper } from "./support/gateway.ts";

let reports = 0;
const snapshot = (state: MachineState, substate: MachineSubstate = "idle"): MachineSnapshot => ({
  timestamp: new Date(Date.UTC(2026, 10, 30, 10) + 200 * reports++).toISOString(),
  state: { state, substate },
  flow: 0, pressure: 0, targetFlow: 0, targetPressure: 0,
  mixTemperature: 92, groupTemperature: 92, targetMixTemperature: 92, targetGroupTemperature: 92,
  profileFrame: 0, steamTemperature: 140,
});

function renderBrew(scaleWeight: number | null = null) {
  const gw = fakeGateway();
  const ws = fakeSockets();
  const Wrapper = queryWrapper();
  const props = {
    workflow: { profile: { title: "Sey Turbo" }, context: { grinderSetting: "10.5" }, steamSettings: { duration: 30 }, rinseData: { duration: 5, targetTemperature: 90, flow: 6 } },
    weight: scaleWeight, weightFlow: null, scaleConnected: scaleWeight !== null, elapsed: 0, trace: [],
    onPickProfiles: () => {}, onPickBeans: () => {},
  };
  const view = render(<BrewView snapshot={snapshot("idle")} {...props} />, { wrapper: Wrapper });
  const runs = (state: MachineState, substate?: MachineSubstate) => view.rerender(<BrewView snapshot={snapshot(state, substate)} {...props} />);
  return { runs, gw, ws };
}

const pressed = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-pressed");

describe("BrewView pane after a group-head run", () => {
  test("opening Flush does not select Custom while presets load", () => {
    renderBrew();
    fireEvent.click(screen.getByRole("button", { name: "Flush" }));
    expect(pressed("Custom")).toBe("false");
  });

  test("returns to Espresso after a flush started at the group head", () => {
    const { runs } = renderBrew();
    expect(pressed("Espresso")).toBe("true");
    runs("flush");
    runs("idle");
    expect(pressed("Espresso")).toBe("true");
    expect(pressed("Flush")).toBe("false");
  });

  test("keeps the pane the user chose, even when another mode ran", () => {
    const { runs } = renderBrew();
    fireEvent.click(screen.getByRole("button", { name: "Steam" }));
    runs("hotWater");
    runs("idle");
    expect(pressed("Steam")).toBe("true");
  });
});


describe("Steam stop", () => {
  test("keeps stop pending after HTTP acknowledgement until the purge and idle", async () => {
    const { runs, gw } = renderBrew();
    gw.on("PUT /machine/state/idle", () => ({ status: 204 }));
    runs("steam", "pouring");
    expect(screen.getByRole("heading", { name: "Steaming" })).toBeTruthy();
    expect(screen.getByRole("timer", { name: "Remaining" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Stop Steam" }));
    await act(async () => {});
    const pending = screen.getByRole("button", { name: "Stopping…" }) as HTMLButtonElement;
    expect(pending.disabled).toBe(true);
    expect(screen.queryByRole("timer")).toBeNull();
    fireEvent.click(pending);
    expect(gw.calls.filter((call) => call.startsWith("PUT"))).toEqual(["PUT /machine/state/idle"]);
    runs("steam", "pouringDone");
    expect(screen.getByText("Purging the wand. Keep clear.")).toBeTruthy();
    expect(screen.queryByRole("timer")).toBeNull();
    runs("steamRinse");
    expect(screen.getByText("Purging the wand. Keep clear.")).toBeTruthy();
    runs("idle");
    expect(screen.queryByText("Purging the wand. Keep clear.")).toBeNull();
    runs("steam", "pouring");
    expect((screen.getByRole("button", { name: "Stop Steam" }) as HTMLButtonElement).disabled).toBe(false);
  });

  const purgeButton = () => screen.getByRole("button", { name: "Purge wand" }) as HTMLButtonElement;
  const puts = (gw: { calls: string[] }) => gw.calls.filter((call) => call.startsWith("PUT"));
  const pass = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));

  describe("before the purge", () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    test("steam that ends on time waits for the user, then purges on one tap", async () => {
      const { runs, gw } = renderBrew();
      gw.on("PUT /machine/state/idle", () => ({ status: 204 }));
      runs("steam", "pouring");
      runs("steam", "puffing");
      runs("steam", "puffing");
      expect(screen.queryByRole("timer")).toBeNull();
      await pass(2_000);
      expect(puts(gw)).toEqual([]);
      expect(purgeButton().disabled).toBe(false);
      fireEvent.click(purgeButton());
      await pass(0);
      expect(puts(gw)).toEqual(["PUT /machine/state/idle"]);
      runs("steam", "pouringDone");
      expect((screen.getByRole("button", { name: "Purging…" }) as HTMLButtonElement).disabled).toBe(true);
      runs("idle");
      expect(screen.queryByRole("region", { name: "Steam readout" })).toBeNull();
    });

    test("a tap meant for Stop never purges", async () => {
      const { runs, gw } = renderBrew();
      gw.on("PUT /machine/state/idle", () => ({ status: 204 }));
      runs("steam", "pouring");
      const stop = screen.getByRole("button", { name: "Stop Steam" });
      runs("steam", "puffing");
      runs("steam", "puffing");
      expect(purgeButton()).not.toBe(stop);
      fireEvent.click(purgeButton());
      await pass(900);
      fireEvent.click(purgeButton());
      expect(puts(gw)).toEqual([]);
      // The next steam session waits again.
      await pass(200);
      runs("idle");
      runs("steam", "pouring");
      runs("steam", "puffing");
      runs("steam", "puffing");
      expect(purgeButton().disabled).toBe(true);
    });

    test("two tap stop: the first stop ends in puffs and the second purges", async () => {
      const { runs, gw } = renderBrew();
      gw.on("PUT /machine/state/idle", () => ({ status: 204 }));
      runs("steam", "pouring");
      fireEvent.click(screen.getByRole("button", { name: "Stop Steam" }));
      await pass(0);
      runs("steam", "puffing");
      runs("steam", "puffing");
      await pass(1_100);
      fireEvent.click(purgeButton());
      await pass(0);
      expect(puts(gw)).toHaveLength(2);
    });

    test("a stop still in flight blocks the purge until it is answered", async () => {
      const { runs } = renderBrew();
      let answer: ((response: Response) => void) | undefined;
      const fetchMock = vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((resolve) => {
        if (init?.method === "PUT") answer = resolve;
      }));
      vi.stubGlobal("fetch", fetchMock);
      runs("steam", "pouring");
      fireEvent.click(screen.getByRole("button", { name: "Stop Steam" }));
      runs("steam", "puffing");
      runs("steam", "puffing");
      await pass(1_100);
      expect(purgeButton().disabled).toBe(true);
      expect(screen.getByText(/The wand may purge/)).toBeTruthy();
      answer?.(new Response(null, { status: 204 }));
      await pass(0);
      await pass(900);
      expect(purgeButton().disabled).toBe(true);
      expect(screen.getByText(/The wand may purge/)).toBeTruthy();
      await pass(200);
      expect(purgeButton().disabled).toBe(false);
      expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(1);
    });

    test("an old puffing report does not arm the purge", async () => {
      const { runs } = renderBrew();
      runs("steam", "puffing");
      await pass(2_000);
      expect(purgeButton().disabled).toBe(true);
      runs("steam", "puffing");
      expect(purgeButton().disabled).toBe(false);
    });

    test("a long purge is not reported as a failed stop", async () => {
      const { runs, gw } = renderBrew();
      gw.on("PUT /machine/state/idle", () => ({ status: 204 }));
      runs("steam", "pouring");
      fireEvent.click(screen.getByRole("button", { name: "Stop Steam" }));
      await pass(0);
      runs("steam", "pouringDone");
      await pass(9_000);
      runs("steam", "puffing");
      expect(screen.queryByRole("alert")).toBeNull();
    });

    test("a failed purge can be tried again", async () => {
      const { runs, gw } = renderBrew();
      gw.on("PUT /machine/state/idle", () => ({ status: 503 }));
      runs("steam", "puffing");
      runs("steam", "puffing");
      await pass(1_100);
      fireEvent.click(purgeButton());
      await pass(0);
      expect(screen.getByRole("alert").textContent).toContain("Use the machine’s controls");
      expect(purgeButton().disabled).toBe(false);
    });

    test("without fresh machine reports, points to the group head and turns Purge off", async () => {
      const { runs } = renderBrew();
      runs("steam", "puffing");
      runs("steam", "puffing");
      await pass(3_100);
      expect(screen.getByText(/Lost contact with the machine. Take the milk away before/)).toBeTruthy();
      expect(purgeButton().disabled).toBe(true);
    });
  });

  test("a purge stopped at the group head sends no command", () => {
    const { runs, gw } = renderBrew();
    runs("steam", "pouring");
    runs("steam", "pouringDone");
    expect((screen.getByRole("button", { name: "Purging…" }) as HTMLButtonElement).disabled).toBe(true);
    expect(gw.calls.filter((call) => call.startsWith("PUT"))).toEqual([]);
  });

  test("an accepted stop without telemetry can be retried after timeout", async () => {
    vi.useFakeTimers();
    try {
      const { runs, gw } = renderBrew();
      gw.on("PUT /machine/state/idle", () => ({ status: 204 }));
      runs("steam", "pouring");
      fireEvent.click(screen.getByRole("button", { name: "Stop Steam" }));
      await act(async () => vi.advanceTimersByTimeAsync(8_100));
      expect(screen.getByRole("alert").textContent).toContain("Could not confirm Stop");
      expect((screen.getByRole("button", { name: "Stop Steam" }) as HTMLButtonElement).disabled).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  test("leaves the physical stop fallback visible after a failed request", async () => {
    const { runs, gw } = renderBrew();
    gw.on("PUT /machine/state/idle", () => ({ status: 503 }));
    runs("steam", "pouring");
    fireEvent.click(screen.getByRole("button", { name: "Stop Steam" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Use the machine’s controls"));
    expect((screen.getByRole("button", { name: "Stop Steam" }) as HTMLButtonElement).disabled).toBe(false);
  });

  test("warns about an explicit profile upload error without writing to the machine", () => {
    const { gw, ws } = renderBrew();
    act(() => ws.push("/devices", { connectionStatus: { error: { kind: "profileUploadFailed" } } }));
    expect(screen.getByRole("alert").textContent).toContain("Decaid could not load the profile");
    act(() => ws.push("/devices", { connectionStatus: { error: null } }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(gw.calls.filter((call) => call.startsWith("PUT"))).toEqual([]);
  });
});


describe("Brew grind number pad", () => {
  test("repeated deltas accumulate on the draft; Set grind writes once", async () => {
    const { gw } = renderBrew();
    const writes: unknown[] = [];
    gw.on("PUT /workflow", (body) => { writes.push(body); return { json: body }; });
    fireEvent.click(screen.getByRole("button", { name: "10.5" }));
    const dialog = within(screen.getByRole("dialog", { name: "Grind" }));
    fireEvent.click(dialog.getByRole("button", { name: "+5" }));
    fireEvent.click(dialog.getByRole("button", { name: "+5" }));
    fireEvent.click(dialog.getByRole("button", { name: "−1" }));
    expect(dialog.getByText("19.5")).toBeTruthy();
    expect(writes).toEqual([]);
    fireEvent.click(dialog.getByRole("button", { name: "Set grind" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(writes).toEqual([{ context: { grinderSetting: "19.5" } }]));
  });

  test("deltas apply to keypad entry, clamp at zero and can be cancelled", () => {
    const { gw } = renderBrew();
    fireEvent.click(screen.getByRole("button", { name: "10.5" }));
    const dialog = within(screen.getByRole("dialog", { name: "Grind" }));
    fireEvent.click(dialog.getByRole("button", { name: "3" }));
    fireEvent.click(dialog.getByRole("button", { name: "−10" }));
    expect(dialog.getByText("0", { selector: ".pad__val" })).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "+1" }));
    expect(dialog.getByText("1", { selector: ".pad__val" })).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "10.5" })).toBeTruthy();
    expect(gw.calls).not.toContain("PUT /workflow");
  });
});

test("idle shows scale setup and planned channels, then restores live shot readings", () => {
  const { runs } = renderBrew();
  expect(screen.getByRole("button", { name: "Connect scale" }).textContent).toContain("Connect scale");
  expect(screen.getByText("Pressure (bar)")).toBeTruthy();
  expect(screen.queryByText("Time s")).toBeNull();
  expect(screen.queryByText("Weight flow g/s")).toBeNull();
  expect(screen.queryByRole("button", { name: "Ghost comparison" })).toBeNull();
  runs("espresso", "pouring");
  expect(screen.getByText("Weight flow g/s")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Ghost comparison" })).toBeNull();
  runs("idle");
  expect(screen.queryByText("Weight flow g/s")).toBeNull();
});

test("idle weight stays visible and tare is available only outside the shot", async () => {
  const { gw, runs } = renderBrew(18.2);
  gw.on("PUT /scale/tare", () => ({ status: 204 }));
  expect(screen.getByText((_, el) => el?.classList.contains("scale-setup__val") === true && el.textContent === "18.2 g")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Tare" }));
  await waitFor(() => expect(gw.calls).toContain("PUT /scale/tare"));
  runs("espresso", "pouring");
  expect(screen.queryByRole("button", { name: "Tare" })).toBeNull();
});

test("low water warns on Brew without blocking, and refill blocks idle Brew", () => {
  fakeGateway();
  fakeSockets();
  const Wrapper = queryWrapper();
  const onOpenSettings = vi.fn();
  const base = {
    workflow: { profile: { title: "Sey Turbo" }, context: { grinderSetting: "10.5" }, steamSettings: { duration: 30 }, rinseData: { duration: 5, targetTemperature: 90, flow: 6 } },
    tankFullMm: 70,
    weight: 0,
    weightFlow: null,
    scaleConnected: true,
    elapsed: 0,
    trace: [],
    onPickProfiles: () => {},
    onPickBeans: () => {},
    onOpenSettings,
  };
  const { rerender } = render(
    <BrewView
      snapshot={snapshot("idle")}
      water={{ currentLevel: 9, refillLevel: 5, fraction: 9 / 70, status: "low" }}
      {...base}
    />,
    { wrapper: Wrapper },
  );
  expect(screen.getAllByRole("status").some((el) => el.textContent?.includes("Water tank low"))).toBe(true);
  expect(screen.getByRole("button", { name: "Espresso" })).toBeTruthy();

  rerender(
    <BrewView
      snapshot={snapshot("idle")}
      water={{ currentLevel: 4, refillLevel: 5, fraction: 4 / 70, status: "refill" }}
      {...base}
    />,
  );
  expect(screen.getByRole("alert").textContent).toContain("Refill water tank");
  expect(screen.queryByRole("button", { name: "Espresso" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Tank settings" }));
  expect(onOpenSettings).toHaveBeenCalledTimes(1);
});
