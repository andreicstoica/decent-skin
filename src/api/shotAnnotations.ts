import { TASTE } from "./tasteVocab";
import type { Annotations } from "./useShots";

/** Bookkeeping the Visualizer plugin writes into extras. Not taste, and not
 * part of the rating draft, so a grind upload does not reset an unsaved rating. */
export const SYNC_EXTRA = new Set(["visualizerId", "uploaded_to_decent", "decent_upload_rejected"]);

export const TASTE_KEYS = new Set(TASTE.map((group) => group.key));

const SCALAR_KEYS = [
  "enjoyment",
  "actualDoseWeight",
  "actualYield",
  "drinkTds",
  "drinkEy",
] as const;

function normalizeTasteValue(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

function normalizeNumber(value: number | null | undefined): number | null {
  if (value === undefined || value === null || Number.isNaN(value)) return null;
  return value;
}

function normalizedExtrasForKey(extras: Annotations["extras"]): Record<string, unknown> {
  const entries: Array<[string, unknown]> = [];
  for (const [key, value] of Object.entries(extras ?? {})) {
    if (SYNC_EXTRA.has(key)) continue;
    if (TASTE_KEYS.has(key)) {
      const normalized = normalizeTasteValue(value);
      if (normalized !== undefined) entries.push([key, normalized]);
      continue;
    }
    entries.push([key, value]);
  }
  entries.sort(([a], [b]) => a.localeCompare(b));
  return Object.fromEntries(entries);
}

export function ratingEditorKey(id: string, annotations: Annotations | null | undefined): string {
  const saved = annotations ?? {};
  return JSON.stringify({
    id,
    enjoyment: saved.enjoyment ?? null,
    espressoNotes: saved.espressoNotes ?? null,
    actualDoseWeight: saved.actualDoseWeight ?? null,
    actualYield: saved.actualYield ?? null,
    drinkTds: saved.drinkTds ?? null,
    drinkEy: saved.drinkEy ?? null,
    extras: normalizedExtrasForKey(saved.extras),
  });
}

export function readTasteSelection(extras: Annotations["extras"]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(extras ?? {})) {
    if (!TASTE_KEYS.has(key)) continue;
    const normalized = normalizeTasteValue(value);
    if (normalized !== undefined) out[key] = normalized;
  }
  return out;
}

export function otherTasteExtras(
  extras: Annotations["extras"],
): Array<{ key: string; label: string; value: string }> {
  if (!extras) return [];
  return Object.entries(extras)
    .filter(
      (entry): entry is [string, string | number] =>
        !SYNC_EXTRA.has(entry[0]) &&
        !TASTE_KEYS.has(entry[0]) &&
        (typeof entry[1] === "string" ? entry[1].trim() !== "" : typeof entry[1] === "number"),
    )
    .map(([key, value]) => ({ key, label: key, value: String(value) }));
}

export function toggleTaste(
  draft: Annotations,
  saved: Annotations | null | undefined,
  key: string,
  option: string,
): Annotations {
  const nextExtras: Record<string, unknown> = { ...(draft.extras ?? {}) };
  const current = normalizeTasteValue(nextExtras[key]);
  const savedValue = normalizeTasteValue(saved?.extras?.[key]);

  if (current === option) {
    if (savedValue !== undefined) nextExtras[key] = null;
    else delete nextExtras[key];
  } else {
    nextExtras[key] = option;
  }

  if (Object.keys(nextExtras).length === 0 && !saved?.extras) {
    const { extras: _extras, ...rest } = draft;
    return rest;
  }
  return { ...draft, extras: nextExtras };
}

export function isAnnotationsDirty(
  draft: Annotations,
  saved: Annotations | null | undefined,
): boolean {
  const base = saved ?? {};
  for (const key of SCALAR_KEYS) {
    if (normalizeNumber(draft[key]) !== normalizeNumber(base[key])) return true;
  }
  if ((draft.espressoNotes || null) !== (base.espressoNotes || null)) return true;

  const draftTaste = readTasteSelection(draft.extras);
  const savedTaste = readTasteSelection(base.extras);
  for (const key of TASTE_KEYS) {
    if (draftTaste[key] !== savedTaste[key]) return true;
  }
  return false;
}

export function buildAnnotationsPayload(
  draft: Annotations,
  saved: Annotations | null | undefined,
): Annotations {
  const { extras: _draftExtras, ...scalars } = draft;
  const savedExtras = saved?.extras ?? undefined;
  const nextExtras: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(savedExtras ?? {})) {
    if (!TASTE_KEYS.has(key)) nextExtras[key] = value;
  }

  const draftTaste = readTasteSelection(draft.extras);
  for (const key of TASTE_KEYS) {
    const selected = draftTaste[key];
    if (selected !== undefined) {
      nextExtras[key] = selected;
    } else if (normalizeTasteValue(savedExtras?.[key]) !== undefined) {
      nextExtras[key] = null;
    }
  }

  if (Object.keys(nextExtras).length === 0) return scalars;
  return { ...scalars, extras: nextExtras };
}
