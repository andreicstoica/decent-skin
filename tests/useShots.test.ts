import { describe, expect, test } from "vitest";
import { shotsQuery } from "../src/api/useShots.ts";

describe("shots page query", () => {
  test("asks for a page of shots and does not filter by enjoyment", () => {
    expect(shotsQuery(100, 0)).toBe("limit=100&offset=0");
    expect(shotsQuery(40, 20)).toBe("limit=40&offset=20");
  });
});
