import { describe, expect, test } from "vitest";
import { grindStatusText, syncShotGrind } from "../src/api/shotVisualizer.ts";

const plugin = "http://fixture/plugins/visualizer.reaplugin";

function route(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const calls: string[] = [];
  globalThis.fetch = async (url, init) => {
    calls.push(`${init?.method ?? "GET"} ${String(url)}`);
    return handler(String(url), init);
  };
  return calls;
}

describe("syncShotGrind", () => {
  test("updates the linked Visualizer shot and does not upload a second copy", async () => {
    const calls = route((url) => {
      expect(url).toBe(`${plugin}/forwardSyncNow`);
      return Response.json({ ok: true, result: { ok: true, visualizerId: "vis-9" } });
    });
    await expect(syncShotGrind(plugin, "shot-1")).resolves.toEqual({ kind: "updated", visualizerId: "vis-9" });
    expect(calls).toEqual([`POST ${plugin}/forwardSyncNow`]);
  });

  test("uploads when the shot has never been linked", async () => {
    const calls = route((url) => {
      if (url.endsWith("/forwardSyncNow")) return Response.json({ ok: true, result: { skipped: "no mapping" } });
      return Response.json({ visualizer_id: "vis-new" }, { status: 202 });
    });
    await expect(syncShotGrind(plugin, "shot-1")).resolves.toEqual({ kind: "updated", visualizerId: "vis-new" });
    expect(calls.map((call) => call.replace(plugin, ""))).toEqual(["POST /forwardSyncNow", "POST /upload"]);
  });

  test("says the shot is not on Visualizer when upload is unavailable", async () => {
    route((url) => {
      if (url.endsWith("/forwardSyncNow")) return Response.json({ ok: true, result: { skipped: "no mapping" } });
      return new Response("", { status: 404 });
    });
    const sync = await syncShotGrind(plugin, "shot-1");
    expect(sync.kind).toBe("not-linked");
    expect(grindStatusText(sync)).toMatch(/not on Visualizer/);
  });

  test("does not upload when Visualizer is not signed in", async () => {
    const calls = route(() => Response.json({ ok: true, result: { skipped: "no credentials" } }));
    const sync = await syncShotGrind(plugin, "shot-1");
    expect(sync.kind).toBe("unavailable");
    expect(grindStatusText(sync)).toMatch(/not signed in/);
    expect(calls).toHaveLength(1);
  });

  test("reports a failed update without uploading a duplicate", async () => {
    const calls = route(() => Response.json({ ok: false, result: { error: "HTTP 500: no" } }, { status: 400 }));
    const sync = await syncShotGrind(plugin, "shot-1");
    expect(sync).toEqual({ kind: "failed", message: "HTTP 500: no" });
    expect(grindStatusText(sync)).toMatch(/did not update/);
    expect(calls).toHaveLength(1);
  });

  test("reports a missing plugin without pretending the grind was uploaded", async () => {
    route(() => new Response("", { status: 404 }));
    const sync = await syncShotGrind(plugin, "shot-1");
    expect(sync.kind).toBe("unavailable");
    expect(grindStatusText(sync)).toMatch(/plugin is not available/);
  });

  test("reports a network failure", async () => {
    globalThis.fetch = async () => { throw new Error("offline"); };
    await expect(syncShotGrind(plugin, "shot-1")).resolves.toEqual({ kind: "failed", message: "offline" });
  });
});
