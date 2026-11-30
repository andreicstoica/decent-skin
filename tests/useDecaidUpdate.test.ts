import { test } from "vitest";
import assert from "node:assert/strict";
import { updateNotice } from "../src/api/useDecaidUpdate.ts";

test("reports an available update with its version and release URL", () => {
  assert.deepEqual(
    updateNotice({ phase: "available", latestVersion: "1.2.3", releaseUrl: "https://example.com/releases/1.2.3" }),
    { text: "Decaid 1.2.3 is available", url: "https://example.com/releases/1.2.3" },
  );
});

test("shows no notice for any other phase", () => {
  assert.equal(updateNotice({ phase: "idle", latestVersion: "1.2.3" }), null);
  assert.equal(updateNotice({ phase: "checking" }), null);
  assert.equal(updateNotice({ phase: "downloading", latestVersion: "1.2.3" }), null);
  assert.equal(updateNotice({ phase: "installing", latestVersion: "1.2.3" }), null);
  assert.equal(updateNotice({ phase: "error", latestVersion: "1.2.3" }), null);
});

test("requires a version to name the update", () => {
  assert.equal(updateNotice({ phase: "available" }), null);
  assert.equal(updateNotice({ phase: "available", latestVersion: "" }), null);
});

test("handles a missing release URL and empty input", () => {
  assert.deepEqual(updateNotice({ phase: "available", latestVersion: "2.0.0" }), {
    text: "Decaid 2.0.0 is available",
    url: null,
  });
  assert.equal(updateNotice(null), null);
  assert.equal(updateNotice(undefined), null);
});
