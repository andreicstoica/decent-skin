import { describe, expect, test } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useCleaning } from "../src/api/useCleaning.ts";
import { fakeGateway, queryWrapper } from "./support/gateway.ts";

const espresso = { title: "Flow profile for milky drinks", beverage_type: "espresso", steps: [] };
const forwardFlush = {
  id: "ff",
  visibility: "hidden",
  profile: { title: "Cleaning/Forward Flush x5", beverage_type: "cleaning", steps: [{ seconds: 20 }, { seconds: 15 }] },
};

function machine() {
  const gw = fakeGateway();
  const state = { workflow: { profile: espresso as Record<string, unknown> }, store: null as unknown, onMachine: "", machineSteps: [] as unknown[] };
  gw.on("GET /profiles", () => ({ json: [forwardFlush] }));
  gw.on("GET /workflow", () => ({ json: state.workflow }));
  gw.on("PUT /workflow", (body) => {
    state.workflow = { ...state.workflow, ...(body as object) };
    return { json: state.workflow };
  });
  gw.on("POST /machine/profile", (body) => {
    state.onMachine = (body as { title: string }).title;
    state.machineSteps = (body as { steps?: unknown[] }).steps ?? [];
    return { json: null };
  });
  gw.on("GET /store/decent-skin/cleaning-restore", () => (state.store ? { json: state.store } : undefined));
  gw.on("POST /store/decent-skin/cleaning-restore", (body) => {
    state.store = body;
    return { json: {} };
  });
  gw.on("DELETE /store/decent-skin/cleaning-restore", () => {
    state.store = null;
    return { json: {} };
  });
  return { gw, state };
}

describe("useCleaning", () => {
  test("saves the espresso profile before the cleaning profile reaches the machine", async () => {
    const { gw, state } = machine();
    const { result } = renderHook(() => useCleaning(), { wrapper: queryWrapper() });

    await act(async () => expect(await result.current.load()).toBe(true));

    const writes = gw.calls.filter((c) => !c.startsWith("GET"));
    expect(writes).toEqual(["POST /store/decent-skin/cleaning-restore", "PUT /workflow", "POST /machine/profile"]);
    expect(state.onMachine).toBe("Cleaning/Forward Flush x5");
    // Decent's own timing, unedited.
    expect(state.machineSteps).toEqual([{ seconds: 20 }, { seconds: 15 }]);
    expect(state.store).toEqual({ profile: espresso });
  });

  test("restore puts the espresso profile back on the machine and clears the record", async () => {
    const { state } = machine();
    const { result } = renderHook(() => useCleaning(), { wrapper: queryWrapper() });
    await act(async () => void (await result.current.load()));

    await act(async () => expect(await result.current.restore()).toBe(true));

    expect(state.onMachine).toBe(espresso.title);
    expect(state.store).toBeNull();
    expect(result.current.loaded).toBe(false);
  });

  test("does not load when the restore record cannot be saved", async () => {
    const { gw, state } = machine();
    gw.on("POST /store/decent-skin/cleaning-restore", () => ({ status: 500 }));
    const { result } = renderHook(() => useCleaning(), { wrapper: queryWrapper() });

    await act(async () => expect(await result.current.load()).toBe(false));

    expect(gw.calls).not.toContain("PUT /workflow");
    expect(state.onMachine).toBe("");
  });

  test("never saves a cleaning profile as the one to restore", async () => {
    const { gw, state } = machine();
    state.workflow = { profile: forwardFlush.profile };
    const { result } = renderHook(() => useCleaning(), { wrapper: queryWrapper() });

    await act(async () => expect(await result.current.load()).toBe(false));

    expect(gw.calls).not.toContain("POST /store/decent-skin/cleaning-restore");
  });

  test("keeps an earlier run's saved profile instead of overwriting it", async () => {
    const { state } = machine();
    const earlier = { title: "Sey Turbo", beverage_type: "espresso" };
    state.store = { profile: earlier };
    state.workflow = { profile: { title: "Cleaning/Forward Flush x5", beverage_type: "cleaning" } };
    const { result } = renderHook(() => useCleaning(), { wrapper: queryWrapper() });

    await act(async () => expect(await result.current.load()).toBe(true));
    await act(async () => void (await result.current.restore()));

    expect(state.onMachine).toBe("Sey Turbo");
  });

  test("reports a missing Forward Flush x5 profile without touching the machine", async () => {
    const { gw } = machine();
    gw.on("GET /profiles", () => ({ json: [] }));
    const { result } = renderHook(() => useCleaning(), { wrapper: queryWrapper() });

    await act(async () => expect(await result.current.load()).toBe(false));

    expect(result.current.noProfile).toBe(true);
    expect(gw.calls.filter((c) => !c.startsWith("GET"))).toEqual([]);
  });

  test("replaces a stale saved profile with the profile now loaded", async () => {
    const { state } = machine();
    // An interrupted clean left Sey Turbo saved, then the user picked another profile.
    state.store = { profile: { title: "Sey Turbo", beverage_type: "espresso" } };
    const { result } = renderHook(() => useCleaning(), { wrapper: queryWrapper() });

    await act(async () => expect(await result.current.load()).toBe(true));
    await act(async () => void (await result.current.restore()));

    expect(state.onMachine).toBe(espresso.title);
  });
});
