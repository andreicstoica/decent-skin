import { expect, test } from "vitest";
import { isCurrentProfile } from "../src/api/currentProfile";
import type { ProfileRecord } from "../src/api/useProfiles";

const record: ProfileRecord = { id: "profile:abc", isDefault: false, profile: { title: "Turbo" } };
test("host hash wins over titles, including unsaved recipe changes", () => {
  expect(isCurrentProfile(record, { profileHash: "profile:abc", profile: { title: "Renamed" } })).toBe(true);
  expect(isCurrentProfile(record, { profileHash: "profile:edited", profile: { title: "Turbo" } })).toBe(false);
});
test("older hosts still match a loaded profile and handle missing data", () => {
  expect(isCurrentProfile(record, { profile: { title: "Turbo" } })).toBe(true);
  expect(isCurrentProfile(record, null)).toBe(false);
});
