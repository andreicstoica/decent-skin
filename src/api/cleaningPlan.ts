/**
 * Pure helpers for the cleaning wizard, kept free of gateway imports so the
 * Node test runner can load them.
 */

export type CleaningKind = "full" | "light";

/** One gate step in the wizard's numbered flow. "done" is a terminal screen. */
export type CleaningStepId =
  | "prepare"
  | "cycle"
  | "cycle1"
  | "cycle2"
  | "dump"
  | "flush"
  | "refit"
  | "finalFlush";

/** A profile step. Decaid accepts `seconds` as a number or a numeric string. */
export interface CleaningStep {
  name?: string;
  pump?: "flow" | "pressure";
  seconds?: string | number;
  flow?: number;
  pressure?: number;
  temperature?: number;
}

/** The profile JSON the gateway returns inside a profile record. */
export interface CleaningProfile {
  title: string;
  beverage_type?: string;
  author?: string;
  notes?: string;
  target_weight?: number;
  steps?: CleaningStep[];
}

/** A `/profiles` record. `visibility` is absent on the existing ProfileRecord. */
export interface CleaningProfileRecord {
  id: string;
  isDefault?: boolean;
  visibility?: string;
  profile: CleaningProfile;
}

/**
 * The bundled "Cleaning/Forward Flush x5" profile, and only that one: the wizard
 * promises five rises, so another cleaning program would not match its steps.
 */
export const CLEANING_PROFILE_TITLE = "Cleaning/Forward Flush x5";

export function resolveCleaningProfile(
  records: readonly CleaningProfileRecord[],
): CleaningProfileRecord | null {
  const wanted = CLEANING_PROFILE_TITLE.toLowerCase();
  return records.find((record) =>
    record.visibility !== "deleted" && (record.profile.title ?? "").trim().toLowerCase() === wanted,
  ) ?? null;
}

/** A cleaning profile must never be saved as the profile to restore. */
export function isCleaningProfile(profile: { beverage_type?: string } | null | undefined): boolean {
  return (profile?.beverage_type ?? "").toLowerCase() === "cleaning";
}

/**
 * A copy of the cleaning profile with every step shortened to five seconds.
 * The input is never mutated.
 */
export function fiveSecondCycle(profile: CleaningProfile): CleaningProfile {
  return {
    ...profile,
    title: `${profile.title} (5 s)`,
    beverage_type: "cleaning",
    steps: (profile.steps ?? []).map((step) => ({ ...step, seconds: 5 })),
  };
}

/** The ordered, numbered steps for a full or light clean (see the wizard). */
export function cleaningSteps(kind: CleaningKind): CleaningStepId[] {
  return kind === "full"
    ? ["prepare", "cycle1", "dump", "flush", "refit", "cycle2", "finalFlush"]
    : ["prepare", "cycle"];
}
