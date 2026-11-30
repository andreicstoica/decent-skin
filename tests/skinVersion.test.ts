import { describe, expect, test } from "vitest";
import { CUBBY_VERSION, installedVersionNote } from "../src/api/skinVersion.ts";
import manifest from "../public/manifest.json" with { type: "json" };

describe("skin version", () => {
  test("the bundle carries the version from public/manifest.json", () => {
    expect(CUBBY_VERSION).toBe(manifest.version);
  });

  test("asks for a reopen when Decaid installed a different version", () => {
    expect(installedVersionNote("0.1.7", "0.1.8")).toBe("Decaid has installed 0.1.8. Reopen Cubby to load it.");
  });

  test("says nothing when the versions match or Decaid reports none", () => {
    expect(installedVersionNote("0.1.7", "0.1.7")).toBeNull();
    expect(installedVersionNote("0.1.7", undefined)).toBeNull();
  });
});
