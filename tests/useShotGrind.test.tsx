import { createElement, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { useSetShotGrind, type ShotDetail } from "../src/api/useShots.ts";
import { fakeGateway } from "./support/gateway.ts";

const shot = {
  id: "shot-1",
  timestamp: "2026-11-28T15:04:00.000Z",
  workflow: { context: { grinderSetting: "12", coffeeName: "Neon" }, profile: { title: "Turbo" } },
  annotations: { enjoyment: 8 },
} satisfies ShotDetail;

function harness() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  client.setQueryData(["shot", "shot-1"], shot);
  client.setQueryData(["shots", 40, 0], { items: [shot], total: 1 });
  const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children);
  return { client, wrapper };
}

describe("useSetShotGrind", () => {
  test("shows the new grind immediately, then keeps it when Decaid and Visualizer confirm", async () => {
    const gw = fakeGateway();
    let saved = "12";
    gw.on("PUT /shots/shot-1", (body) => {
      saved = (body as { workflow: { context: { grinderSetting: string } } }).workflow.context.grinderSetting;
      return { json: { ...shot, workflow: { ...shot.workflow, context: { ...shot.workflow.context, grinderSetting: saved } } } };
    });
    gw.on("POST /plugins/visualizer.reaplugin/forwardSyncNow", () => ({ json: { ok: true, result: { ok: true, visualizerId: "vis-1" } } }));
    gw.on("GET /shots/shot-1", () => ({ json: { ...shot, workflow: { ...shot.workflow, context: { ...shot.workflow.context, grinderSetting: saved } } } }));
    const { client, wrapper } = harness();
    const { result } = renderHook(() => useSetShotGrind("shot-1"), { wrapper });
    result.current.mutate("10.5");
    await waitFor(() => expect(client.getQueryData<ShotDetail>(["shot", "shot-1"])?.workflow?.context?.grinderSetting).toBe("10.5"));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(client.getQueryData<{ items: ShotDetail[] }>(["shots", 40, 0])?.items[0].workflow?.context?.grinderSetting).toBe("10.5");
    expect(gw.calls).toContain("POST /plugins/visualizer.reaplugin/forwardSyncNow");
    expect(gw.calls).not.toContain("POST /plugins/visualizer.reaplugin/upload");
  });

  test("rolls the grind back when Decaid rejects the save", async () => {
    const gw = fakeGateway();
    gw.on("PUT /shots/shot-1", () => ({ status: 500, json: {} }));
    gw.on("GET /shots/shot-1", () => ({ json: shot }));
    const { client, wrapper } = harness();
    const { result } = renderHook(() => useSetShotGrind("shot-1"), { wrapper });
    result.current.mutate("4");
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(client.getQueryData<ShotDetail>(["shot", "shot-1"])?.workflow?.context?.grinderSetting).toBe("12");
    expect(gw.calls.some((call) => call.includes("visualizer"))).toBe(false);
  });
});
