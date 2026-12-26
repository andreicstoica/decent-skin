import {
  formatAltitude,
  hasDossierContent,
  readBagDossier,
  type BagDossier,
  type BagFieldSource,
  type BagSource,
  type RoasterRecipe,
} from "./bagDossier";
import {
  applyBagResult,
  type BagLookupQuery,
  type BagLookupResult,
  type BagReadResult,
} from "./bagLookup";
import type { BatchPatch, Bean, BeanBatchRecord } from "./useBeans";

export const DRAFT_KEY = "cubby:bag-draft";
export const today = () => new Date().toISOString().slice(0, 10);

export type BagFormField =
  | "roaster"
  | "name"
  | "country"
  | "region"
  | "producer"
  | "processing"
  | "variety"
  | "altitude"
  | "roastLevel"
  | "roastDate"
  | "harvestDate"
  | "weight"
  | "notes"
  | "decaf"
  | "decafProcess"
  | "species"
  | "farmStory"
  | "producerNotes"
  | "roasterRecipeNotes";

export interface BagFormValues {
  roaster: string;
  name: string;
  country: string;
  region: string;
  producer: string;
  processing: string;
  variety: string;
  altitude: string;
  roastLevel: string;
  roastDate: string;
  harvestDate: string;
  weight: string;
  notes: string;
  decaf: boolean;
  decafProcess: string;
  species: string;
  frozen: boolean;
  farmStory: string;
  producerNotes: string;
  roasterRecipeNotes: string;
}

export interface BagFormDraft {
  values: BagFormValues;
  touched: BagFormField[];
  fieldSources: Record<string, BagFieldSource>;
  dossier: BagDossier | null;
}

export interface DossierMeta {
  lookedUpAt?: string;
  model?: string;
  roasterCountry?: string;
  roasterRecipe?: RoasterRecipe | null;
  sources: BagSource[];
}

export interface BagFormState {
  values: BagFormValues;
  touched: Set<BagFormField>;
  fieldSources: Record<string, BagFieldSource>;
  dossierMeta: DossierMeta;
}

export type BagFormAction =
  | {
      type: "edit";
      field: keyof BagFormValues;
      value: BagFormValues[keyof BagFormValues];
    }
  | {
      type: "apply";
      source: "bag" | "web";
      incoming: Partial<BagReadResult & BagLookupResult>;
      lookupRoaster?: string;
      model?: string;
      lookedUpAt?: string;
      roasterRecipe?: RoasterRecipe | null;
      sources?: BagSource[];
    };

const VALID_FIELDS = new Set<BagFormField>([
  "roaster",
  "name",
  "country",
  "region",
  "producer",
  "processing",
  "variety",
  "altitude",
  "roastLevel",
  "roastDate",
  "harvestDate",
  "weight",
  "notes",
  "decaf",
  "decafProcess",
  "species",
  "farmStory",
  "producerNotes",
  "roasterRecipeNotes",
]);

export function buildInitialValues(
  bean?: Bean,
  batch?: BeanBatchRecord,
  dossier?: BagDossier | null,
): BagFormValues {
  const isEdit = Boolean(bean);
  return {
    roaster: bean?.roaster ?? "",
    name: bean?.name ?? "",
    country: bean?.country ?? "",
    region: bean?.region ?? "",
    producer: bean?.producer ?? "",
    processing: bean?.processing ?? "",
    variety: bean?.variety?.join(", ") ?? "",
    altitude: formatAltitude(bean?.altitude),
    roastLevel: batch?.roastLevel ?? "",
    roastDate: batch?.roastDate ? batch.roastDate.slice(0, 10) : isEdit ? "" : today(),
    harvestDate: batch?.harvestDate ?? "",
    weight: String(batch?.weightRemaining ?? batch?.weight ?? (isEdit ? "" : 250)),
    notes: bean?.notes ?? "",
    decaf: Boolean(bean?.decaf),
    decafProcess: bean?.decafProcess ?? "",
    species: bean?.species ?? "",
    frozen: Boolean(batch?.frozen),
    farmStory: dossier?.farmStory ?? "",
    producerNotes: dossier?.producerNotes ?? "",
    roasterRecipeNotes: dossier?.roasterRecipe?.notes ?? "",
  };
}

function sanitizeDraftValues(raw: Record<string, unknown>): BagFormValues {
  const base = buildInitialValues();
  const out: Record<string, string | boolean> = { ...base };
  for (const [key, fallback] of Object.entries(base)) {
    const candidate = raw[key];
    if (typeof fallback === "boolean") {
      if (typeof candidate === "boolean") out[key] = candidate;
    } else if (typeof candidate === "string") {
      out[key] = candidate;
    }
  }
  return out as unknown as BagFormValues;
}

export function readBagDraft(): BagFormDraft | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BagFormDraft> | null;
    if (!parsed || typeof parsed !== "object" || !parsed.values || typeof parsed.values !== "object" || Array.isArray(parsed.values)) {
      return null;
    }
    const touched = Array.isArray(parsed.touched)
      ? parsed.touched.filter((f): f is BagFormField => typeof f === "string" && VALID_FIELDS.has(f as BagFormField))
      : [];
    const fieldSources: Record<string, BagFieldSource> = {};
    if (parsed.fieldSources && typeof parsed.fieldSources === "object" && !Array.isArray(parsed.fieldSources)) {
      for (const [k, v] of Object.entries(parsed.fieldSources)) {
        if (VALID_FIELDS.has(k as BagFormField) && (v === "bag" || v === "web" || v === "user")) {
          fieldSources[k] = v;
        }
      }
    }
    const dossier = parsed.dossier ? readBagDossier({ cubby: parsed.dossier }) : null;
    return {
      values: sanitizeDraftValues(parsed.values as unknown as Record<string, unknown>),
      touched,
      fieldSources,
      dossier,
    };
  } catch {
    return null;
  }
}

export function writeBagDraft(draft: BagFormDraft): void {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Private mode or storage quota full: session still works without draft persistence.
  }
}

export function clearBagDraft(): void {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // Ignore storage failures.
  }
}

export function initBagFormState({
  bean,
  batch,
}: {
  bean?: Bean;
  batch?: BeanBatchRecord;
}): BagFormState {
  if (bean) {
    const existingDossier = readBagDossier(bean.extras);
    return {
      values: buildInitialValues(bean, batch, existingDossier),
      touched: new Set<BagFormField>(),
      fieldSources: existingDossier?.fieldSources ? { ...existingDossier.fieldSources } : {},
      dossierMeta: {
        lookedUpAt: existingDossier?.lookedUpAt,
        model: existingDossier?.model,
        roasterCountry: existingDossier?.roasterCountry,
        roasterRecipe: existingDossier?.roasterRecipe ?? null,
        sources: existingDossier?.sources ?? [],
      },
    };
  }

  const draft = readBagDraft();
  if (draft) {
    return {
      values: draft.values,
      touched: new Set<BagFormField>(draft.touched),
      fieldSources: draft.fieldSources,
      dossierMeta: {
        lookedUpAt: draft.dossier?.lookedUpAt,
        model: draft.dossier?.model,
        roasterCountry: draft.dossier?.roasterCountry,
        roasterRecipe: draft.dossier?.roasterRecipe ?? null,
        sources: draft.dossier?.sources ?? [],
      },
    };
  }

  return {
    values: buildInitialValues(),
    touched: new Set<BagFormField>(),
    fieldSources: {},
    dossierMeta: { sources: [] },
  };
}

export function bagFormReducer(state: BagFormState, action: BagFormAction): BagFormState {
  if (action.type === "edit") {
    const nextValues = { ...state.values, [action.field]: action.value };
    if (action.field === "frozen") {
      return { ...state, values: nextValues };
    }
    const nextTouched = new Set(state.touched);
    nextTouched.add(action.field as BagFormField);
    return {
      ...state,
      values: nextValues,
      touched: nextTouched,
      fieldSources: { ...state.fieldSources, [action.field]: "user" },
      ...(action.field === "roaster"
        ? { dossierMeta: { ...state.dossierMeta, roasterCountry: undefined } }
        : {}),
    };
  }

  const merged = applyBagResult(
    state.values,
    state.touched,
    state.fieldSources,
    action.incoming,
    action.source,
  );
  const nextMeta: DossierMeta =
    action.source === "web"
      ? {
          lookedUpAt: action.lookedUpAt ?? state.dossierMeta.lookedUpAt,
          model: action.model ?? state.dossierMeta.model,
          roasterCountry: action.lookupRoaster !== undefined && action.lookupRoaster !== state.values.roaster
            ? state.dossierMeta.roasterCountry
            : action.incoming.roasterCountry ?? state.dossierMeta.roasterCountry,
          roasterRecipe: action.roasterRecipe ?? null,
          sources: action.sources ?? [],
        }
      : {
          ...state.dossierMeta,
          roasterCountry: merged.values.roaster === state.values.roaster ? state.dossierMeta.roasterCountry : undefined,
          model: action.model ?? state.dossierMeta.model,
        };
  return {
    ...state,
    values: merged.values,
    fieldSources: merged.fieldSources,
    dossierMeta: nextMeta,
  };
}

export function buildBagDossier(state: BagFormState): BagDossier | null {
  const { values, fieldSources, dossierMeta } = state;
  const baseRecipe = dossierMeta.roasterRecipe;
  const hasRecipeNumbers = Boolean(
    baseRecipe &&
      (baseRecipe.dose != null ||
        baseRecipe.yield != null ||
        baseRecipe.timeSeconds != null ||
        baseRecipe.temperatureC != null ||
        baseRecipe.restDays != null),
  );
  const recipeNotes = values.roasterRecipeNotes.trim() || undefined;
  const roasterRecipe: RoasterRecipe | null =
    hasRecipeNumbers || recipeNotes
      ? {
          ...(baseRecipe ?? {}),
          notes: recipeNotes ?? null,
        }
      : null;

  const dossier: BagDossier = {
    schema: 1,
    ...(dossierMeta.lookedUpAt ? { lookedUpAt: dossierMeta.lookedUpAt } : {}),
    ...(dossierMeta.model ? { model: dossierMeta.model } : {}),
    ...(dossierMeta.roasterCountry ? { roasterCountry: dossierMeta.roasterCountry } : {}),
    ...(values.farmStory.trim() ? { farmStory: values.farmStory.trim() } : {}),
    ...(values.producerNotes.trim() ? { producerNotes: values.producerNotes.trim() } : {}),
    ...(roasterRecipe ? { roasterRecipe } : {}),
    ...(dossierMeta.sources.length ? { sources: dossierMeta.sources } : {}),
    ...(Object.keys(fieldSources).length ? { fieldSources } : {}),
  };

  return hasDossierContent(dossier) ? dossier : null;
}

export function buildLookupQuery(values: BagFormValues): BagLookupQuery {
  const varietyList = values.variety
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    ...(values.roaster.trim() ? { roaster: values.roaster.trim() } : {}),
    ...(values.name.trim() ? { name: values.name.trim() } : {}),
    ...(values.country.trim() ? { country: values.country.trim() } : {}),
    ...(values.region.trim() ? { region: values.region.trim() } : {}),
    ...(values.producer.trim() ? { producer: values.producer.trim() } : {}),
    ...(values.processing.trim() ? { processing: values.processing.trim() } : {}),
    ...(varietyList.length ? { variety: varietyList } : {}),
    ...(values.harvestDate.trim() ? { harvestDate: values.harvestDate.trim() } : {}),
  };
}

export function buildBatchInput(
  values: BagFormValues,
  validWeight: number | undefined,
  roastDateOverride?: string,
): BatchPatch {
  return {
    roastDate: (roastDateOverride !== undefined ? roastDateOverride : values.roastDate) || undefined,
    roastLevel: values.roastLevel.trim() || undefined,
    harvestDate: values.harvestDate.trim() || undefined,
    weight: validWeight && validWeight > 0 ? validWeight : undefined,
    frozen: values.frozen || undefined,
  };
}

export function mergeReadWarnings(
  readWarnings: readonly string[],
  hasRoastDate: boolean,
  roastDateTouched: boolean,
): string[] {
  const out = [...readWarnings];
  if (!hasRoastDate && !roastDateTouched && !out.some((w) => /roast\s*date/i.test(w))) {
    out.push("Roast date wasn’t read — add it from the bag if printed.");
  }
  return out;
}
