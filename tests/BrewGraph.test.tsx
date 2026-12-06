import { act, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { expect, test, vi } from "vitest";
import { BrewGraph } from "../src/components/BrewGraph";
import { fakeGateway } from "./support/gateway";

test("a live run reserves the recent recipe horizon, then grows only on overrun", async () => {
  vi.stubGlobal("ResizeObserver", class {
    report: ResizeObserverCallback;
    constructor(report: ResizeObserverCallback) { this.report = report; }
    observe() {
      this.report([{ contentRect: { width: 860, height: 260 } } as ResizeObserverEntry], this as unknown as ResizeObserver);
    }
    disconnect() {}
  });
  try {
    const profile = { title: "Sey Turbo", steps: [{ pump: "flow", flow: 5, seconds: 70, transition: "fast" }] };
    const workflow = { profile };
    const earlierShot = { id: "past", workflow, stopReason: "machineEnded", timestamp: "2026-11-29T10:00:00Z" };
    const gw = fakeGateway();
    gw.on("GET /shots?limit=50&order=desc&profileTitle=Sey+Turbo", () => ({ json: { items: [earlierShot], total: 1 } }));
    gw.on("GET /shots/past", () => ({ json: { ...earlierShot, measurements: [0, 25].map((t) => ({
      machine: { timestamp: new Date(Date.parse(earlierShot.timestamp) + t * 1000).toISOString(),
        state: { substate: "pouring" }, pressure: 8 },
    })) } }));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const clientWrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const renderState = (live: boolean, elapsed: number) => <BrewGraph workflow={workflow} elapsed={elapsed}
      live={live} timestamp="2026-11-30T10:00:00Z" trace={[{ t: elapsed, pressure: 8 }]} />;
    const view = render(renderState(false, 0), { wrapper: clientWrapper });
    await act(async () => {
      await waitFor(() => expect(client.getQueriesData({ queryKey: ["shots", "horizon"] })[0]?.[1]).toEqual([25]));
    });
    view.rerender(renderState(true, 20));
    const chart = () => within(screen.getByRole("img", { name: "Live espresso trace and pump targets" }));
    expect(chart().getByText("30s")).toBeTruthy();
    expect(chart().queryByText("40s")).toBeNull();
    view.rerender(renderState(true, 31));
    expect(chart().getByText("35s")).toBeTruthy();
    expect(chart().queryByText("40s")).toBeNull();
  } finally {
    vi.unstubAllGlobals();
  }
});
