import { test } from "vitest";
import assert from "node:assert/strict";
import { formatReadyIn, timeToReadyLabel } from "../src/api/useTimeToReady.ts";

test("formats milliseconds as m:ss", () => {
  assert.equal(formatReadyIn(120_000), "2:00");
  assert.equal(formatReadyIn(90_000), "1:30");
  assert.equal(formatReadyIn(5_000), "0:05");
  assert.equal(formatReadyIn(5_999), "0:06");
});

test("returns null when there is no countdown value", () => {
  assert.equal(formatReadyIn(0), null);
  assert.equal(formatReadyIn(-1), null);
  assert.equal(formatReadyIn(Number.NaN), null);
  assert.equal(formatReadyIn(null), null);
  assert.equal(formatReadyIn(undefined), null);
});

test("only a heating frame yields a label", () => {
  assert.equal(timeToReadyLabel({ status: "heating", remainingTimeMs: 120_000 }), "2:00");
  assert.equal(timeToReadyLabel({ status: "not_heating", remainingTimeMs: null }), null);
  assert.equal(timeToReadyLabel({ status: "insufficient_data", remainingTimeMs: null }), null);
  assert.equal(timeToReadyLabel(null), null);
  assert.equal(timeToReadyLabel(undefined), null);
});
