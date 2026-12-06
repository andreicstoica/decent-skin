import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import { favoriteRecipeContext } from "../src/api/favoriteRecipe";
import type { MachineSnapshot } from "../src/api/types";
import type { ShotSummary } from "../src/api/useShots";
import { BrewView } from "../src/views/BrewView";
import { fakeGateway, fakeSockets, queryWrapper } from "./support/gateway";

const turbo = { title: "Sey Turbo", target_weight: 45, steps: [{ name: "Pour", pump: "flow" as const, flow: 4, seconds: 30 }] };
const milky = { title: "Milky", target_weight: 32, steps: [{ name: "Pour", pump: "pressure" as const, pressure: 8, seconds: 30 }] };
const existing = { beanBatchId: "coffee-batch", grinderId: "grinder", grinderModel: "Model", targetDoseWeight: 18, targetYield: 32, grinderSetting: "11" };
const recorded = { ...existing, targetDoseWeight: 17.5, targetYield: 43, grinderSetting: "13.5" };
const shot: ShotSummary = {
  id: "matching", timestamp: "2026-11-29T12:00:00Z", stopReason: "targetWeight",
  workflow: { profile: turbo, context: recorded },
  annotations: { actualYield: 44.5 },
};
const snap: MachineSnapshot = {
  timestamp: "2026-11-30T10:00:00Z", state: { state: "idle", substate: "idle" },
  flow: 0, pressure: 0, targetFlow: 0, targetPressure: 0,
  mixTemperature: 0, groupTemperature: 0, targetMixTemperature: 0, targetGroupTemperature: 0,
  profileFrame: 0, steamTemperature: 0,
};
const shotsPath = "GET /shots?limit=50&offset=0&order=desc&beanBatchId=coffee-batch&profileTitle=Sey+Turbo";

function renderFavorites(items: ShotSummary[], current = existing, status = 200) {
  const gateway = fakeGateway();
  fakeSockets();
  gateway.on("GET /store/decent-skin?full=1", () => ({
    json: { favorites: { favoriteIds: ["milky", "turbo"], oneOffReturnId: null } },
  }));
  gateway.on("GET /profiles?visibility=visible", () => ({
    json: [{ id: "milky", profile: milky }, { id: "turbo", profile: turbo }],
  }));
  gateway.on(shotsPath, () => ({ status, json: { items, total: items.length } }));
  gateway.on("GET /workflow", () => ({ json: { profile: milky, context: current } }));
  const writes: unknown[] = [];
  gateway.on("PUT /workflow", (body) => { writes.push(body); return { json: body }; });
  render(<BrewView snapshot={snap} workflow={{ profile: milky, context: existing }}
    weight={null} weightFlow={null} scaleConnected={false} elapsed={0} trace={[]}
    onPickProfiles={() => {}} onPickBeans={() => {}} />, { wrapper: queryWrapper() });
  return { writes, gateway };
}

test("Favorite switch loads the latest successful same-batch recipe in one write", async () => {
  const { writes, gateway } = renderFavorites([
    { ...shot, id: "wrong-coffee", timestamp: "2026-11-30T08:00:00Z", workflow: { profile: turbo, context: { ...recorded, beanBatchId: "other" } } },
    { ...shot, id: "bad", timestamp: "2026-11-30T07:00:00Z", stopReason: "noScale" },
    { ...shot, id: "old", timestamp: "2026-11-29T08:00:00Z", workflow: { profile: turbo, context: { ...recorded, targetYield: 39 } } },
    shot,
  ]);
  fireEvent.click(await screen.findByRole("button", { name: "Sey Turbo" }));
  await waitFor(() => expect(writes).toEqual([{
    profile: turbo, context: { targetDoseWeight: 17.5, targetYield: 43, grinderSetting: "13.5" },
  }]));
  expect(gateway.calls.filter((call) => call.startsWith("PUT"))).toEqual(["PUT /workflow"]);
});

test("A history error still loads the built-in yield without guessing dose or grind", async () => {
  const { writes } = renderFavorites([], existing, 503);
  fireEvent.click(await screen.findByRole("button", { name: "Sey Turbo" }));
  await waitFor(() => expect(writes).toEqual([{ profile: turbo, context: { targetYield: 45 } }]));
});

test("A concurrent manual dose edit and different grinder aren't clobbered", async () => {
  const { writes } = renderFavorites([shot], { ...existing, targetDoseWeight: 19, grinderId: "different" });
  fireEvent.click(await screen.findByRole("button", { name: "Sey Turbo" }));
  await waitFor(() => expect(writes).toEqual([{ profile: turbo, context: { targetYield: 43 } }]));
});

test("Same title with different execution, an unknown grinder and invalid history never guess", () => {
  const changed = { ...turbo, steps: [{ ...turbo.steps[0], flow: 5 }] };
  expect(favoriteRecipeContext(changed, existing, shot)).toEqual({ targetYield: 45 });
  expect(favoriteRecipeContext(turbo, { ...existing, grinderId: undefined }, shot))
    .toEqual({ targetDoseWeight: 17.5, targetYield: 43 });
  expect(favoriteRecipeContext(turbo, { ...existing, grinderBurrs: "new burrs" }, shot))
    .toEqual({ targetDoseWeight: 17.5, targetYield: 43 });
  expect(favoriteRecipeContext({ ...turbo, target_weight: undefined })).toBeUndefined();
});
