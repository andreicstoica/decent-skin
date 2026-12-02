import { describe, expect, test } from "vitest";
import { saveShotGrind, shouldSaveGrind, withGrinderSetting } from "../src/api/shotGrind.ts";
import { ratingEditorKey } from "../src/views/ShotDetailView.tsx";

const body = (init?: RequestInit) => JSON.parse(String(init?.body));
const stored = {
  id: "shot-1",
  workflow: {
    context: { coffeeName: "Neon", grinderSetting: "12", grinderModel: "Niche", targetDoseWeight: 18 },
    profile: { title: "Turbo" },
  },
  annotations: { enjoyment: 8 },
};

describe("saveShotGrind", () => {
  test("patches only the grind and confirms Decaid echoed it", async () => {
    globalThis.fetch = async (url, init) => {
      expect(url).toBe("http://fixture/shots/shot-1");
      expect(init?.method).toBe("PUT");
      expect(body(init)).toEqual({ workflow: { context: { grinderSetting: "11.5" } } });
      return Response.json({
        ...stored,
        workflow: { ...stored.workflow, context: { ...stored.workflow.context, grinderSetting: "11.5" } },
      });
    };
    const saved = await saveShotGrind("http://fixture/shots/shot-1", "shot-1", " 11.5 ");
    expect(saved.workflow.context.grinderSetting).toBe("11.5");
    expect(saved.workflow.context.coffeeName).toBe("Neon");
    expect(saved.annotations.enjoyment).toBe(8);
  });

  test("does not report success when the gateway ignores the grind", async () => {
    globalThis.fetch = async () => Response.json(stored);
    await expect(saveShotGrind("fixture", "shot-1", "11")).rejects.toThrow(/did not confirm/);
  });

  test("does not confirm a different shot", async () => {
    globalThis.fetch = async () => Response.json({ ...stored, id: "other", workflow: { context: { grinderSetting: "9" } } });
    await expect(saveShotGrind("fixture", "shot-1", "9")).rejects.toThrow(/did not confirm/);
  });

  test("surfaces gateway and network failures", async () => {
    globalThis.fetch = async () => new Response("", { status: 500 });
    await expect(saveShotGrind("fixture", "shot-1", "9")).rejects.toThrow(/gateway 500/);
    globalThis.fetch = async () => { throw new Error("Network unavailable"); };
    await expect(saveShotGrind("fixture", "shot-1", "9")).rejects.toThrow(/Network unavailable/);
  });

  test("rejects an empty or oversized setting before calling Decaid", async () => {
    globalThis.fetch = async () => { throw new Error("should not fetch"); };
    await expect(saveShotGrind("fixture", "shot-1", "   ")).rejects.toThrow(/Enter a grind/);
    await expect(saveShotGrind("fixture", "shot-1", "x".repeat(33))).rejects.toThrow(/32/);
  });
});

describe("ratingEditorKey", () => {
  test("ignores Visualizer bookkeeping so a grind upload does not reset the rating draft", () => {
    const rating = { enjoyment: 8, espressoNotes: "sweet", extras: { body: "syrupy" } };
    const withSync = { ...rating, extras: { ...rating.extras, visualizerId: "vis-1", uploaded_to_decent: "1" } };
    expect(ratingEditorKey("shot-1", rating)).toBe(ratingEditorKey("shot-1", withSync));
    expect(ratingEditorKey("shot-1", rating)).not.toBe(ratingEditorKey("shot-1", { ...rating, enjoyment: 6 }));
  });
});

describe("shouldSaveGrind", () => {
  test("saves a changed grind and retries the same grind only after Visualizer failed", () => {
    expect(shouldSaveGrind("11.5", "12", false)).toBe(true);
    expect(shouldSaveGrind("12", "12", false)).toBe(false);
    expect(shouldSaveGrind("12", "12", true)).toBe(true);
    expect(shouldSaveGrind("", "12", true)).toBe(false);
  });
});

describe("withGrinderSetting", () => {
  test("replaces the grind and keeps the rest of the shot", () => {
    const next = withGrinderSetting(stored, "10");
    expect(next.workflow.context.grinderSetting).toBe("10");
    expect(next.workflow.context.coffeeName).toBe("Neon");
    expect(next.workflow.profile.title).toBe("Turbo");
    expect(stored.workflow.context.grinderSetting).toBe("12");
  });
});
