export type CleaningKind = "full" | "light";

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

export interface CleaningProfile {
  title: string;
  beverage_type?: string;
  author?: string;
  notes?: string;
  target_weight?: number;
  steps?: CleaningStep[];
}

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

export function cleaningPulse(steps: CleaningStep[], frame: number | undefined) {
  if (frame === undefined || !Number.isInteger(frame) || !steps[frame]) return null;
  const rising = steps.map(step => step.pressure != null
    ? Number(step.pressure) > 0 : /^pressure rise\b/i.test(step.name ?? ""));
  if (rising.filter(Boolean).length !== 5) return null;
  const pulse = rising.slice(0, frame + 1).filter(Boolean).length;
  return pulse ? { pulse, paused: !rising[frame] } : null;
}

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

export function cleaningSteps(kind: CleaningKind): CleaningStepId[] {
  return kind === "full"
    ? ["prepare", "cycle1", "dump", "flush", "refit", "cycle2", "finalFlush"]
    : ["prepare", "cycle"];
}
