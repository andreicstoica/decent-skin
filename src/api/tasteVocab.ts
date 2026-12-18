/**
 * Fixed vocabulary, tap-only. The learner consumes these; free text is for
 * reading, not for learning from. Values are stored verbatim in
 * annotations.extras so they stay comparable across shots forever.
 */
export type TasteSection = "extraction" | "taste";

export interface TasteGroup {
  key: string;
  label: string;
  section: TasteSection;
  options: string[];
}

export const TASTE: TasteGroup[] = [
  { key: "flowLooked", label: "Flow looked", section: "extraction", options: ["Even", "Spritzy", "Gushed", "Choked"] },
  { key: "acidity", label: "Acidity", section: "taste", options: ["Low", "Right", "High"] },
  { key: "bitterness", label: "Bitterness", section: "taste", options: ["Low", "Right", "High"] },
  { key: "body", label: "Body", section: "taste", options: ["Thin", "Right", "Heavy"] },
  { key: "clarity", label: "Clarity", section: "taste", options: ["Muddy", "Mixed", "Clear"] },
];

export const EXTRACTION_GROUPS = TASTE.filter((group) => group.section === "extraction");
export const TASTE_GROUPS = TASTE.filter((group) => group.section === "taste");

/**
 * Native 0–10 enjoyment scale, matching Decaid's canonical `annotations.enjoyment`.
 */
export const ENJOYMENT = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export const toDecaidEnjoyment = (score: number) => Math.max(0, Math.min(10, Math.round(score)));
export const fromDecaidEnjoyment = (score?: number | null) =>
  score === undefined || score === null ? undefined : Math.max(0, Math.min(10, Math.round(score)));
