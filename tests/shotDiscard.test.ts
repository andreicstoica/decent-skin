import { test } from "node:test";
import assert from "node:assert/strict";
import { shouldDiscardShot, storedShotSeconds } from "../src/api/shotDiscard.ts";

test("shots at or under the threshold are discarded", () => {
  assert.equal(shouldDiscardShot(0, 5), true);
  assert.equal(shouldDiscardShot(3, 5), true);
  assert.equal(shouldDiscardShot(5, 5), true);
});

test("shots longer than the threshold are kept", () => {
  assert.equal(shouldDiscardShot(5.1, 5), false);
  assert.equal(shouldDiscardShot(6, 5), false);
});

test("a zero threshold keeps every shot", () => {
  assert.equal(shouldDiscardShot(0, 0), false);
  assert.equal(shouldDiscardShot(1, 0), false);
});

test("a negative threshold never discards", () => {
  assert.equal(shouldDiscardShot(1, -1), false);
});

const frame = (timestamp: string, substate?: string) => ({ machine: { timestamp, state: { substate } } });

test("stored length uses the extraction frames", () => {
  assert.equal(storedShotSeconds([
    frame("2026-11-29T10:00:00.000Z", "preparingForShot"),
    frame("2026-11-29T10:00:02.000Z", "preinfusion"),
    frame("2026-11-29T10:00:30.000Z", "pouring"),
    frame("2026-11-29T10:00:33.000Z", "pouringDone"),
  ]), 28);
});

test("stored length falls back to every timed frame", () => {
  assert.equal(storedShotSeconds([frame("2026-11-29T10:00:00.000Z"), frame("2026-11-29T10:00:04.000Z")]), 4);
});

test("stored length is unknown with fewer than two timestamps", () => {
  assert.equal(storedShotSeconds([frame("2026-11-29T10:00:00.000Z", "pouring")]), null);
  assert.equal(storedShotSeconds([]), null);
  assert.equal(storedShotSeconds(undefined), null);
});
