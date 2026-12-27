import { Profiler } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import * as shotGraph from "../src/components/shotGraph.ts";
import App from "../src/App.tsx";
import { fakeGateway, fakeSockets, queryWrapper } from "./support/gateway.ts";

const makeSnapshot = (i: number) => ({
  timestamp: new Date(Date.UTC(2026, 11, 18, 12, 0, i)).toISOString(),
  state: { state: "idle" as const, substate: "idle" as const },
  flow: (i % 10) * 0.1,
  pressure: (i % 9) * 0.2,
  targetFlow: 2,
  targetPressure: 8,
  mixTemperature: 92,
  groupTemperature: 92,
  targetMixTemperature: 92,
  targetGroupTemperature: 92,
  profileFrame: 0,
  steamTemperature: 140,
});

const makeShots = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: `shot-${i}`,
    timestamp: new Date(Date.UTC(2026, 11, 18, 10, 0, i)).toISOString(),
    stopReason: "targetWeight",
    workflow: {
      profile: { title: "Sey Turbo" },
      context: {
        coffeeName: "Neon Sorbet",
        coffeeRoaster: "September",
        beanBatchId: "batch-1",
        targetDoseWeight: 18,
        targetYield: 36,
        grinderSetting: "12",
      },
    },
    annotations: { enjoyment: 8 },
  }));

const sampleProfile = {
  title: "Sey Turbo",
  beverage_type: "espresso",
  target_weight: 36,
  steps: [
    { name: "Fill", pump: "flow", transition: "fast", seconds: 8, flow: 4 },
    { name: "Pour", pump: "pressure", transition: "smooth", seconds: 20, pressure: 6 },
  ],
};

function setupGateway() {
  const gw = fakeGateway();
  const ws = fakeSockets();
  gw.on("GET /workflow", () => ({ json: { profile: sampleProfile, context: { coffeeName: "Neon Sorbet", coffeeRoaster: "September", beanBatchId: "batch-1" } } }));
  gw.on("GET /shots?limit=100&offset=0", () => ({ json: { items: makeShots(100), total: 100 } }));
  gw.on("GET /beans?includeArchived=false", () => ({ json: [] }));
  gw.on("GET /bean-batches?includeArchived=false", () => ({ json: [] }));
  gw.on("GET /profiles", () => ({ json: [] }));
  gw.on("GET /store/decent-skin?full=1", () => ({ json: {} }));
  gw.on("GET /settings", () => ({ json: { gatewayMode: "tracking", themeMode: "system" } }));
  gw.on("POST /machine/heartbeat", () => ({ json: {} }));
  return { gw, ws };
}

describe("telemetry render isolation benchmark", () => {
  test("Shots tab: 100 machine + 100 scale steady-state frames", async () => {
    const { ws } = setupGateway();
    let appRenders = 0;
    let dateCalls = 0;
    const origDateToLocale = Date.prototype.toLocaleDateString;
    const dateSpy = vi.spyOn(Date.prototype, "toLocaleDateString").mockImplementation(function (this: Date, ...args) {
      dateCalls += 1;
      return origDateToLocale.apply(this, args);
    });

    render(
      <Profiler id="App" onRender={() => { appRenders += 1; }}>
        <App />
      </Profiler>,
      { wrapper: queryWrapper() },
    );

    await act(async () => {
      await Promise.resolve();
      ws.push("/machine/snapshot", makeSnapshot(0));
    });
    fireEvent.click(screen.getByRole("button", { name: "Shots" }));
    await waitFor(() => expect(screen.getAllByRole("button", { name: /Neon Sorbet/ }).length).toBe(100));
    await waitFor(() => expect(screen.queryByText("Gateway offline")).toBeNull());

    const startAppRenders = appRenders;
    const startDateCalls = dateCalls;

    for (let i = 1; i <= 100; i++) {
      await act(async () => {
        ws.push("/machine/snapshot", makeSnapshot(i));
      });
      await act(async () => {
        ws.push("/scale/snapshot", {
          timestamp: new Date(Date.UTC(2026, 11, 18, 12, 0, i)).toISOString(),
          weight: i * 0.1,
          weightFlow: 0.5,
          battery: 80,
          timerValue: null,
        });
      });
    }

    dateSpy.mockRestore();
    expect(appRenders - startAppRenders).toBe(0);
    expect(dateCalls - startDateCalls).toBe(0);
  });

  test("Idle Brew tab: 100 machine frames", async () => {
    const { ws } = setupGateway();
    const identitySpy = vi.spyOn(shotGraph, "profileIdentity");

    render(<App />, { wrapper: queryWrapper() });

    await act(async () => {
      await Promise.resolve();
      ws.push("/machine/snapshot", makeSnapshot(0));
    });
    await waitFor(() => expect(screen.getByText("Pressure (bar)")).toBeTruthy());
    await waitFor(() => expect(screen.queryByText("Gateway offline")).toBeNull());

    const startIdentityCalls = identitySpy.mock.calls.length;

    for (let i = 1; i <= 100; i++) {
      await act(async () => {
        ws.push("/machine/snapshot", makeSnapshot(i));
      });
    }

    const identityDelta = identitySpy.mock.calls.length - startIdentityCalls;
    identitySpy.mockRestore();
    expect(identityDelta).toBe(0);
  });
});

test("double-clicking the fan slider saves Decaid's default threshold", async () => {
  const { gw, ws } = setupGateway();
  const save = vi.fn(() => ({ json: {} }));
  gw.on("GET /machine/settings", () => ({ json: { fan: 51 } }));
  gw.on("POST /machine/settings", save);
  render(<App />, { wrapper: queryWrapper() });
  await act(async () => ws.push("/machine/snapshot", makeSnapshot(0)));
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  fireEvent.click(screen.getByRole("button", { name: "Devices" }));
  fireEvent.doubleClick(await screen.findByRole("slider", { name: /Fan threshold/ }));
  await waitFor(() => expect(save).toHaveBeenCalledWith({ fan: 55 }));
});

test("Settings keeps tasks separate and water alerts jump directly to maintenance", async () => {
  const { ws } = setupGateway();
  render(<App />, { wrapper: queryWrapper() });
  await act(async () => ws.push("/machine/snapshot", makeSnapshot(0)));
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  const sections = screen.getByRole("navigation", { name: "Settings sections" });
  const first = sections.querySelector("button");
  expect(first?.textContent).toBe("System & updates");
  expect(first?.getAttribute("aria-current")).toBe("page");
  expect(screen.getByRole("heading", { name: "Cubby" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Shot log" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Brewing" }));
  expect(screen.getByRole("heading", { name: "Shot log" })).toBeTruthy();
  act(() => ws.push("/machine/snapshot", { ...makeSnapshot(1), state: { state: "needsWater", substate: "idle" } }));
  fireEvent.click(screen.getByRole("button", { name: "Refill water" }));
  expect(screen.getByRole("heading", { name: "Tank" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "Cleaning" })).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Shot log" })).toBeNull();
});

test("idle warm-up preserves the shot graph and waits for readiness even at target", async () => {
  const { ws } = setupGateway();
  const { container } = render(<App />, { wrapper: queryWrapper() });
  const plugin = "/plugins/time-to-ready.reaplugin/timeToReady";
  await act(async () => {
    ws.push("/machine/snapshot", { ...makeSnapshot(0), groupTemperature: 57 });
    ws.push(plugin, { status: "heating", remainingTimeMs: 18000 });
  });
  expect(screen.getByText("Ready in 0:18")).toBeTruthy();
  expect(screen.getByText("Pressure (bar)")).toBeTruthy();
  const pixels = () => [...container.querySelectorAll(".dots rect")];
  expect(pixels()).toHaveLength(200);
  expect(pixels().filter((cell) => cell.getAttribute("fill")?.includes("--border-default"))).toHaveLength(100);
  const heat = () => container.querySelector<SVGSVGElement>(".dots")!.style.animationDelay;
  expect(heat()).toBe("-57s");
  expect(container.querySelectorAll('.dots rect[fill="currentColor"]')).toHaveLength(100);
  act(() => ws.push("/machine/snapshot", { ...makeSnapshot(1), groupTemperature: 57, targetGroupTemperature: 80 }));
  expect(heat()).toBe("-57s");
  expect(container.querySelectorAll('.dots rect[fill="currentColor"]').length).toBeGreaterThan(100);
  act(() => ws.push("/machine/snapshot", makeSnapshot(1)));
  expect(heat()).toBe("-92s");
  expect(container.querySelector(".dots__edge")).toBeTruthy();
  act(() => ws.push(plugin, { status: "reached", remainingTimeMs: 0 }));
  expect(screen.getByText("Ready")).toBeTruthy();
  expect(container.querySelector(".dots__edge")).toBeNull();
  expect(pixels()).toHaveLength(0);
});

test("ready shows only mix temperature after espresso until recovery starts", async () => {
  const { ws } = setupGateway();
  render(<App />, { wrapper: queryWrapper() });
  await act(async () => {
    ws.push("/machine/snapshot", { ...makeSnapshot(0), state: { state: "espresso", substate: "pouring" } });
  });
  act(() => ws.push("/machine/snapshot", { ...makeSnapshot(1), mixTemperature: 91, groupTemperature: 89 }));
  const status = screen.getByText("Ready").closest(".heat__row");
  expect(status?.textContent).toBe("GroupReady91°C");
  expect(status?.querySelector("svg")).toBeNull();
  act(() => ws.push("/plugins/time-to-ready.reaplugin/timeToReady", { status: "heating", remainingTimeMs: 8000 }));
  expect(screen.getByText("Ready in 0:08")).toBeTruthy();
  expect(screen.queryByTitle("Since last shot")).toBeNull();
});
