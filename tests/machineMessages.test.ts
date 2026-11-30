import { test } from "vitest";
import assert from "node:assert/strict";
import { abortMessage } from "../src/api/machineMessages.ts";

test("maps documented abort reasons to their messages", () => {
  assert.equal(abortMessage("noScale"), "Shot blocked: connect the scale");
  assert.equal(abortMessage("tareUnconfirmed"), "Shot blocked: the scale did not confirm tare");
});

test("tolerates unknown reasons and empty input", () => {
  assert.equal(abortMessage("profileSkip"), null);
  assert.equal(abortMessage(""), null);
  assert.equal(abortMessage(null), null);
  assert.equal(abortMessage(undefined), null);
});
