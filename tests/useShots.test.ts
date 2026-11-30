import { describe, expect, test } from "vitest";
import { TOP_RATED_MIN_ENJOYMENT, shotsQuery } from "../src/api/useShots.ts";

describe("shots minEnjoyment filter", () => {
  test("Rated 8+ uses the rating screen's 0-10 scale", () => {
    expect(TOP_RATED_MIN_ENJOYMENT).toBe(8);
  });

  test("shotsQuery omits minEnjoyment when absent or zero", () => {
    expect(shotsQuery(100, 0)).toBe("limit=100&offset=0");
    expect(shotsQuery(100, 0, 0)).toBe("limit=100&offset=0");
  });

  test("shotsQuery includes minEnjoyment when positive", () => {
    expect(shotsQuery(100, 0, TOP_RATED_MIN_ENJOYMENT)).toBe("limit=100&offset=0&minEnjoyment=8");
  });
});
