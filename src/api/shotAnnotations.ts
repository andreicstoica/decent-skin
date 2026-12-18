import type { Annotations } from "./useShots";

/** Bookkeeping the Visualizer plugin writes into extras. Not taste, and not
 * part of the rating draft, so a grind upload does not reset an unsaved rating. */
export const SYNC_EXTRA = new Set(["visualizerId", "uploaded_to_decent", "decent_upload_rejected"]);

export function ratingEditorKey(id: string, annotations: Annotations | null | undefined) {
  const saved = annotations ?? {};
  const extras = Object.fromEntries(
    Object.entries(saved.extras ?? {}).filter(([key]) => !SYNC_EXTRA.has(key)).sort(([a], [b]) => a.localeCompare(b)),
  );
  return JSON.stringify({
    id,
    enjoyment: saved.enjoyment ?? null,
    espressoNotes: saved.espressoNotes ?? null,
    actualDoseWeight: saved.actualDoseWeight ?? null,
    actualYield: saved.actualYield ?? null,
    drinkTds: saved.drinkTds ?? null,
    drinkEy: saved.drinkEy ?? null,
    extras,
  });
}
