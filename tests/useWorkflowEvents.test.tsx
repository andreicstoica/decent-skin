import { act, renderHook, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { useWorkflowEvents } from "../src/api/useWorkflowEvents";
import { useWorkflow } from "../src/api/useWorkflow";
import { fakeGateway, fakeSockets, queryWrapper } from "./support/gateway";

const event = (revision: number, title: string, kind = "workflow.updated") => ({ version: 1, event: kind, data: { revision, workflow: { profile: { title } } } });

test("shared stream applies snapshots and ordered updates, rejecting malformed or stale frames", async () => {
  const gw = fakeGateway();
  gw.on("GET /workflow", () => ({ json: { profile: { title: "REST" } } }));
  const ws = fakeSockets();
  const { result } = renderHook(() => { useWorkflowEvents(); return [useWorkflow(), useWorkflow()]; }, { wrapper: queryWrapper() });
  await waitFor(() => expect(result.current[0].data?.profile?.title).toBe("REST"));
  act(() => ws.push("/app/events", event(2, "Before snapshot")));
  expect(result.current[0].data?.profile?.title).toBe("REST");
  act(() => ws.push("/app/events", event(10, "Snapshot", "workflow.snapshot")));
  await waitFor(() => expect(result.current[0].data?.profile?.title).toBe("Snapshot"));
  act(() => {
    ws.push("/app/events", event(11, "Live"));
    ws.push("/app/events", event(9, "Stale"));
    ws.push("/app/events", event(8, "Repeated snapshot", "workflow.snapshot"));
    ws.push("/app/events", { ...event(12, "Unknown"), version: 2 });
    ws.push("/app/events", { version: 1, event: "workflow.updated", data: { revision: 12, workflow: [] } });
  });
  await waitFor(() => expect(result.current[1].data?.profile?.title).toBe("Live"));
});

test("closing the feed restores REST polling and reconnect accepts a fresh lower revision", async () => {
  vi.useFakeTimers();
  try {
    const gw = fakeGateway();
    let title = "REST";
    gw.on("GET /workflow", () => ({ json: { profile: { title } } }));
    const ws = fakeSockets();
    const { result } = renderHook(() => { useWorkflowEvents(); return useWorkflow(25); }, { wrapper: queryWrapper() });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(result.current.data?.profile?.title).toBe("REST");
    await act(async () => {
      ws.push("/app/events", event(100, "Stream", "workflow.snapshot"));
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(result.current.data?.profile?.title).toBe("Stream");
    title = "Fallback";
    await act(async () => {
      ws.disconnect("/app/events");
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(result.current.data?.profile?.title).toBe("Fallback");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1100);
    });
    await act(async () => {
      ws.push("/app/events", event(1, "Restarted", "workflow.snapshot"));
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(result.current.data?.profile?.title).toBe("Restarted");
  } finally {
    vi.useRealTimers();
  }
});

test("an older or silent host continues polling", async () => {
  const gw = fakeGateway();
  let title = "Before";
  gw.on("GET /workflow", () => ({ json: { profile: { title } } }));
  fakeSockets();
  const { result } = renderHook(() => { useWorkflowEvents(); return useWorkflow(25); }, { wrapper: queryWrapper() });
  await waitFor(() => expect(result.current.data?.profile?.title).toBe("Before"));
  title = "Polled";
  await waitFor(() => expect(result.current.data?.profile?.title).toBe("Polled"));
});

test("an in-flight REST read cannot overwrite a newer event", async () => {
  const ws = fakeSockets();
  let resolve!: (response: Response) => void;
  globalThis.fetch = vi.fn(() => new Promise<Response>(r => { resolve = r; }));
  const { result } = renderHook(() => { useWorkflowEvents(); return useWorkflow(); }, { wrapper: queryWrapper() });
  await waitFor(() => expect(resolve).toBeDefined());
  act(() => ws.push("/app/events", event(5, "New", "workflow.snapshot")));
  await waitFor(() => expect(result.current.data?.profile?.title).toBe("New"));
  await act(async () => resolve(new Response(JSON.stringify({ profile: { title: "Old" } }))));
  expect(result.current.data?.profile?.title).toBe("New");
});
