import { describe, expect, it } from "vitest";
import { findGhostShot, ghostMatch, graphProfile, profilePlan } from "../src/components/shotGraph";
import { extraProfiles, extraction, measurements, milky, mockHistory, turbo } from "../src/dev/mockShots";

const now = Date.parse("2026-12-18T20:00:00Z");
const { shots, beans, batches } = mockHistory(now);

describe("mock history", () => {
  it.each([milky, turbo, ...extraProfiles.map(item => item.profile)])("plots every planned step for $title", (profile) => {
    expect(profilePlan(graphProfile(profile)).targets).toHaveLength(profile.steps.length);
  });

  it.each([milky, turbo])("has a usable ghost for $title on the home batch", async (profile) => {
    const match = ghostMatch({ profile, context: { beanBatchId: "batch-neon" } });
    const result = await findGhostShot(match!, now,
      async () => ({ items: shots, total: shots.length }),
      async (id) => shots.find((shot) => shot.id === id) ?? null);
    const trace = result.shot!.trace;
    expect(trace.length).toBeGreaterThan(70);
    expect(trace.some((point) => point.weightFlow! > 1)).toBe(true);
    expect(trace.at(-1)!.pressure).toBeLessThan(Math.max(...trace.map((point) => point.pressure!)));
  });

  it("keeps the recipe, bag, scale and extraction yield consistent", () => {
    expect(shots.map((s) => s.timestamp)).toEqual(shots.map((s) => s.timestamp).sort().reverse());
    for (const shot of shots) {
      const batch = batches.find((b) => b.id === shot.workflow.context.beanBatchId)!;
      expect(batch.roastDate < shot.timestamp).toBe(true);
      expect(beans.find((bean) => bean.id === batch.beanId)?.name).toBe(shot.workflow.context.coffeeName);
      const { actualDoseWeight, actualYield, drinkTds, drinkEy } = shot.annotations;
      expect(drinkEy).toBeCloseTo(actualYield * drinkTds / actualDoseWeight);
      expect(shot.measurements.at(-2)?.scale?.weight).toBe(actualYield);
      expect(shot.measurements.at(-1)?.machine.state.substate).toBe("pouringDone");
    }
  });

  it("keeps early stops partial and omits scale samples when disconnected", () => {
    const sample = extraction(milky.title, 30, 36, 0.3);
    expect(sample(3).weight).toBeLessThan(1);
    expect(sample(30).weight).toBe(36);
    const frames = measurements(now, 3, sample, false);
    expect(frames.every((frame) => frame.scale === undefined)).toBe(true);
    expect(frames.at(-2)?.machine.pressure).toBe(sample(3).pressure);
  });
});
