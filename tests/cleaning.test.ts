import { test } from "vitest";
import assert from "node:assert/strict";
import { cleaningPulse, cleaningSteps, isCleaningProfile, resolveCleaningProfile, type CleaningProfileRecord } from "../src/api/cleaningPlan.ts";

test("cleaning follows the uploaded pressure frames through pauses and skips unknown progress", () => {
  const steps = Array.from({ length: 9 }, (_, i) => ({ pressure: i % 2 === 0 ? 2 : 0 }));
  assert.deepEqual(cleaningPulse(steps, 0), { pulse: 1, paused: false });
  assert.deepEqual(cleaningPulse(steps, 3), { pulse: 2, paused: true });
  assert.deepEqual(cleaningPulse(steps, 8), { pulse: 5, paused: false });
  assert.equal(cleaningPulse(steps, 9), null);
  assert.equal(cleaningPulse(steps, undefined), null);
  assert.equal(cleaningPulse([], 0), null);
});

const forwardFlush: CleaningProfileRecord = {
  id: "forward-flush",
  isDefault: false,
  visibility: "visible",
  profile: {
    title: "Cleaning/Forward Flush x5",
    beverage_type: "cleaning",
    steps: [
      { name: "Pressure rise 1", pump: "pressure", seconds: "20.00", pressure: 2 },
      { name: "Pause 1", pump: "pressure", seconds: "15.00", pressure: 0 },
    ],
  },
};

const otherCleaning: CleaningProfileRecord = {
  id: "rinse",
  visibility: "visible",
  profile: { title: "Rinse", beverage_type: "cleaning", steps: [{ name: "Step", seconds: "10.00" }] },
};

const espresso: CleaningProfileRecord = {
  id: "espresso",
  visibility: "visible",
  profile: { title: "Espresso", beverage_type: "espresso", steps: [] },
};

test("resolveCleaningProfile prefers the forward-flush profile by title", () => {
  assert.equal(resolveCleaningProfile([otherCleaning, forwardFlush, espresso])?.id, "forward-flush");
});

test("resolveCleaningProfile matches the exact title, ignoring case and outer spaces", () => {
  const cased = { ...forwardFlush, profile: { ...forwardFlush.profile, title: "  cleaning/forward flush X5 " } };
  assert.equal(resolveCleaningProfile([cased])?.id, "forward-flush");
});

test("resolveCleaningProfile rejects near-miss titles", () => {
  for (const title of ["Cleaning/Forward Flush x50", "My Cleaning/Forward Flush x5 copy", "Cleaning/Forward flush"]) {
    const near = { ...forwardFlush, profile: { ...forwardFlush.profile, title } };
    assert.equal(resolveCleaningProfile([near]), null, title);
  }
});

test("resolveCleaningProfile ignores deleted records", () => {
  const deleted = { ...forwardFlush, visibility: "deleted" };
  assert.equal(resolveCleaningProfile([deleted, espresso]), null);
  assert.equal(resolveCleaningProfile([deleted, otherCleaning]), null);
});

test("resolveCleaningProfile accepts only Forward Flush x5", () => {
  assert.equal(resolveCleaningProfile([espresso, otherCleaning]), null);
  assert.equal(resolveCleaningProfile([espresso]), null);
});

test("isCleaningProfile matches the cleaning beverage type in any case", () => {
  assert.equal(isCleaningProfile({ beverage_type: "CLEANING" }), true);
  assert.equal(isCleaningProfile({ beverage_type: "espresso" }), false);
  assert.equal(isCleaningProfile(null), false);
});

test("cleaningSteps lists the full and light flows in order", () => {
  assert.deepEqual(cleaningSteps("full"), ["prepare", "cycle1", "dump", "flush", "refit", "cycle2", "finalFlush"]);
  assert.deepEqual(cleaningSteps("light"), ["prepare", "cycle"]);
});
