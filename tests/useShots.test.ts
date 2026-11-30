import { describe, expect, test } from "vitest";
import { TOP_RATED_MIN_ENJOYMENT, shotsQuery } from "../src/api/useShots.ts";

describe("shots minEnjoyment filter", () => {
  test("shotsQuery omits minEnjoyment when absent or zero", () => {
    expect(shotsQuery(100, 0)).toBe("limit=100&offset=0");
    expect(shotsQuery(100, 0, 0)).toBe("limit=100&offset=0");
  });

  test("Rated 8+ asks Decaid for enjoyment 8 and up on its 0-10 scale", () => {
    expect(shotsQuery(100, 0, TOP_RATED_MIN_ENJOYMENT)).toBe("limit=100&offset=0&minEnjoyment=8");
  });
});
