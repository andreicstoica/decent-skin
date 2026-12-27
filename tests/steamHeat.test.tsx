import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test } from "vitest";
import { steamReady, steamStartedCold } from "../src/api/steamHeat.ts";
import { pushMachineSnapshot, resetTelemetryStore } from "../src/api/telemetryStore.ts";
import type { MachineSnapshot, MachineState } from "../src/api/types.ts";
import { useWorkflow } from "../src/api/useWorkflow.ts";
import { HeatStatus } from "../src/components/HeatStatus.tsx";
import { SteamPanel } from "../src/components/DrinkPanels.tsx";
import { BrewView } from "../src/views/BrewView.tsx";
import { fakeGateway, fakeSockets, queryWrapper } from "./support/gateway.ts";

const snapshot = (state: MachineState, steamTemperature: number): MachineSnapshot => ({
  timestamp: new Date().toISOString(), state: { state, substate: state === "steam" ? "pouring" : "idle" },
  flow: 0, pressure: 0, targetFlow: 0, targetPressure: 0, mixTemperature: 92, groupTemperature: 92,
  targetMixTemperature: 92, targetGroupTemperature: 92, profileFrame: 0, steamTemperature,
});
const steamSettings = (targetTemperature: number) => ({ targetTemperature, duration: 40, flow: 0.9 });

beforeEach(() => { resetTelemetryStore(); });

test("ready near the target, held through small dips, judged afresh for a new target", () => {
  expect(steamReady(null, 144, 150)).toBe(false);
  expect(steamReady(null, 145, 150)).toBe(true);
  expect(steamReady({ target: 150, ready: true }, 140, 150)).toBe(true);
  expect(steamReady({ target: 150, ready: true }, 139, 150)).toBe(false);
  expect(steamReady({ target: 150, ready: true }, 146, 155)).toBe(false);
});

test("a cold start needs a known start, a heater that is on, and a real gap", () => {
  expect(steamStartedCold(97, 150)).toBe(true);
  expect(steamStartedCold(140, 150)).toBe(false);
  expect(steamStartedCold(null, 150)).toBe(false);
  expect(steamStartedCold(97, 0)).toBe(false);
});

describe("top bar rows", () => {
  const rows = (view: ReturnType<typeof render>) => [...view.container.querySelectorAll(".heat__row")].map((row) => row.textContent);
  const props = { groupReady: true, countdown: null, temperature: 92, target: 92 };
  const setup = (target: number) => {
    const gw = fakeGateway();
    gw.on("GET /workflow", () => ({ json: { steamSettings: steamSettings(target) } }));
    return queryWrapper();
  };

  test("steam heats while the group is ready, then stays ready through a dip", async () => {
    const view = render(<HeatStatus {...props} steam={99} />, { wrapper: setup(150) });
    expect(rows(view)).toEqual(["GroupReady92°C"]);
    await waitFor(() => expect(rows(view)).toEqual(["GroupReady92°C", "SteamHeating, 99 / 150°C"]));
    view.rerender(<HeatStatus {...props} steam={147} />);
    expect(rows(view)[1]).toBe("SteamReady147°C");
    view.rerender(<HeatStatus {...props} steam={142} />);
    expect(rows(view)[1]).toBe("SteamReady142°C");
    view.rerender(<HeatStatus {...props} steam={138} />);
    expect(rows(view)[1]).toBe("SteamHeating, 138 / 150°C");
  });

  test("shows the countdown for the group and Off for the steam heater", async () => {
    const view = render(<HeatStatus {...props} groupReady={false} countdown="Ready in 0:40" steam={60} />, { wrapper: setup(0) });
    await waitFor(() => expect(rows(view)).toEqual(["GroupReady in 0:40", "SteamOff"]));
  });
});

describe("steam heater prompt", () => {
  // As in the app, where the workflow has loaded before the pane opens.
  function SteamPaneOnceLoaded() {
    return useWorkflow().data ? <SteamPanel /> : null;
  }
  function open(target: number) {
    const gw = fakeGateway();
    let current = target;
    gw.on("GET /workflow", () => ({ json: { steamSettings: steamSettings(current) } }));
    gw.on("PUT /workflow", () => { current = current ? 0 : 150; return { json: { steamSettings: steamSettings(current) } }; });
    render(<SteamPaneOnceLoaded />, { wrapper: queryWrapper() });
    return () => gw.calls.filter((call) => call.startsWith("PUT"));
  }

  test("turns the heater on only when asked, and keeps its row so nothing moves", async () => {
    const puts = open(0);
    const button = await screen.findByRole("button", { name: "Turn on steam heater" });
    expect(puts()).toEqual([]);
    fireEvent.click(button);
    expect(await screen.findByText("Steam heater is on")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Turn on steam heater" })).toBeNull();
    expect(puts()).toEqual(["PUT /workflow"]);
  });

  test("does not appear when the user switches the heater off in the pane", async () => {
    const puts = open(150);
    fireEvent.click(await screen.findByRole("button", { name: "Off" }));
    await waitFor(() => expect(puts()).toHaveLength(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "Off" }).getAttribute("aria-pressed")).toBe("true"));
    expect(screen.queryByText("Steam heater is off")).toBeNull();
  });
});

describe("cold start note", () => {
  function steamFrom(temperature: number | null) {
    fakeGateway();
    fakeSockets();
    if (temperature !== null) pushMachineSnapshot(snapshot("idle", temperature));
    const running = snapshot("steam", 120);
    pushMachineSnapshot(running);
    render(<BrewView snapshot={running} workflow={{ steamSettings: steamSettings(150) }} weight={null} weightFlow={null}
      scaleConnected={false} elapsed={0} trace={[]} onPickProfiles={() => {}} onPickBeans={() => {}} />, { wrapper: queryWrapper() });
  }
  const note = () => screen.queryByText(/still warming up/)?.textContent;

  test("names the temperature steam started at, and keeps it as the heater climbs", () => {
    steamFrom(97);
    act(() => pushMachineSnapshot(snapshot("steam", 149)));
    expect(note()).toBe("Steam was still warming up (97 of 150°C). It may start weak.");
  });
  test("says nothing when the heater was warm", () => {
    steamFrom(146);
    expect(note()).toBeUndefined();
  });
  test("says nothing when the start was not seen", () => {
    steamFrom(null);
    expect(note()).toBeUndefined();
  });
});
