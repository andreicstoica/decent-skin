import { test } from "vitest";
import assert from "node:assert/strict";
import { cleaningSteps, fiveSecondCycle, isCleaningProfile, resolveCleaningProfile, type CleaningProfileRecord } from "../src/api/cleaningPlan.ts";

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

test("fiveSecondCycle shortens every step and relabels the profile", () => {
  const out = fiveSecondCycle(forwardFlush.profile);
  assert.equal(out.title, "Cleaning/Forward Flush x5 (5 s)");
  assert.equal(out.beverage_type, "cleaning");
  assert.deepEqual(out.steps?.map((s) => s.seconds), [5, 5]);
  assert.equal(out.steps?.[0].name, "Pressure rise 1");
  assert.equal(out.steps?.[0].pressure, 2);
});

test("fiveSecondCycle preserves fields it does not touch", () => {
  const profile = { ...forwardFlush.profile, target_weight: 42 };
  const out = fiveSecondCycle(profile);
  assert.equal(out.target_weight, 42);
});

test("fiveSecondCycle does not mutate its input", () => {
  const before = JSON.stringify(forwardFlush.profile);
  const out = fiveSecondCycle(forwardFlush.profile);
  assert.equal(JSON.stringify(forwardFlush.profile), before);
  assert.notEqual(out, forwardFlush.profile);
  assert.notEqual(out.steps, forwardFlush.profile.steps);
});

test("cleaningSteps lists the full and light flows in order", () => {
  assert.deepEqual(cleaningSteps("full"), ["prepare", "cycle1", "dump", "flush", "refit", "cycle2", "finalFlush"]);
  assert.deepEqual(cleaningSteps("light"), ["prepare", "cycle"]);
});
