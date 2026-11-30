import { describe, expect, test } from "vitest";
import { listRoasters, matchesRoaster, NO_ROASTER } from "../src/api/beanFilters.ts";
import type { BeanWithBatches } from "../src/api/useBeans.ts";

const bag = (roaster: string, name = "Bean"): BeanWithBatches => ({
  bean: { id: name, roaster, name },
  batches: [],
});

describe("bean roaster filter", () => {
  test("listRoasters dedupes and maps blank roasters to No roaster", () => {
    const items = [bag("Sey"), bag(""), bag("Onyx"), bag("Sey"), bag("  ")];
    expect(listRoasters(items)).toEqual(["No roaster", "Onyx", "Sey"]);
  });

  test("matchesRoaster selects every roaster when none is chosen", () => {
    expect(matchesRoaster(bag("Sey").bean, "")).toBe(true);
  });

  test("matchesRoaster matches an exact roaster", () => {
    expect(matchesRoaster(bag("Sey").bean, "Sey")).toBe(true);
    expect(matchesRoaster(bag("Sey").bean, "Onyx")).toBe(false);
  });

  test("matchesRoaster matches blank roasters under No roaster", () => {
    expect(matchesRoaster(bag("").bean, NO_ROASTER)).toBe(true);
    expect(matchesRoaster(bag(" ").bean, NO_ROASTER)).toBe(true);
    expect(matchesRoaster(bag("Sey").bean, NO_ROASTER)).toBe(false);
  });
});
