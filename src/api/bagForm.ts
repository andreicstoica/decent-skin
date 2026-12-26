import {
  formatAltitude,
  hasDossierContent,
  isRecord,
  readBagDossier,
  type BagDossier,
  type BagFieldSource,
  type BagSource,
  type RoasterRecipe,
} from "./bagDossier";
import type { BagLookupQuery, BagLookupResult, BagReadResult } from "./bagLookup";
import type { BatchPatch, Bean, BeanBatchRecord } from "./useBeans";

export const DRAFT_KEY = "cubby:bag-draft";
export const today = () => new Date().toISOString().slice(0, 10);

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

const FORM_FIELDS = [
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
] as const satisfies readonly (keyof BagFormValues)[];
export type BagFormField = typeof FORM_FIELDS[number];

const VALID_FIELDS = new Set<string>(FORM_FIELDS);
function isFormField(field: unknown): field is BagFormField {
  return typeof field === "string" && VALID_FIELDS.has(field);
}

function buildInitialValues(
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
  const out = buildInitialValues();
  for (const key of [...FORM_FIELDS, "frozen"] as const) {
    const candidate = raw[key];
    if (key === "decaf" || key === "frozen") {
      if (typeof candidate === "boolean") out[key] = candidate;
    } else if (typeof candidate === "string") {
      out[key] = candidate;
    }
  }
  return out;
}

export function readBagDraft(): BagFormDraft | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !isRecord(parsed.values)) return null;
    const touched = Array.isArray(parsed.touched) ? parsed.touched.filter(isFormField) : [];
    const fieldSources: Record<string, BagFieldSource> = {};
    if (isRecord(parsed.fieldSources)) {
      for (const [k, v] of Object.entries(parsed.fieldSources)) {
        if (isFormField(k) && (v === "bag" || v === "web" || v === "user")) {
          fieldSources[k] = v;
        }
      }
    }
    const dossier = parsed.dossier ? readBagDossier({ cubby: parsed.dossier }) : null;
    return {
      values: sanitizeDraftValues(parsed.values),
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

function setIfAllowed(
  next: BagFormValues,
  sources: Record<string, BagFieldSource>,
  touched: ReadonlySet<BagFormField>,
  field: Exclude<BagFormField, "decaf">,
  incomingValue: string | null | undefined,
  source: "bag" | "web",
  allowOverBag = false,
) {
  if (!incomingValue || !incomingValue.trim()) return;
  if (touched.has(field) || sources[field] === "user") return;
  if (source === "web" && sources[field] === "bag" && !allowOverBag) return;
  next[field] = incomingValue.trim();
  sources[field] = source;
}

/** Deliberately cleared fields still count as user edits. */
export function applyBagResult(
  current: BagFormValues,
  touched: ReadonlySet<BagFormField>,
  fieldSources: Record<string, BagFieldSource>,
  incoming: Partial<BagReadResult & BagLookupResult>,
  source: "bag" | "web",
): { values: BagFormValues; fieldSources: Record<string, BagFieldSource> } {
  const next: BagFormValues = { ...current };
  const sources: Record<string, BagFieldSource> = { ...fieldSources };

  if (source === "bag") {
    setIfAllowed(next, sources, touched, "roaster", incoming.roaster, source);
    setIfAllowed(next, sources, touched, "name", incoming.name, source);
  }

  setIfAllowed(next, sources, touched, "country", incoming.country, source);
  setIfAllowed(next, sources, touched, "region", incoming.region, source);
  setIfAllowed(next, sources, touched, "producer", incoming.producer, source);
  setIfAllowed(next, sources, touched, "processing", incoming.processing, source);
  setIfAllowed(
    next,
    sources,
    touched,
    "variety",
    incoming.variety?.length ? incoming.variety.join(", ") : null,
    source,
  );
  setIfAllowed(
    next,
    sources,
    touched,
    "altitude",
    incoming.altitude ? formatAltitude(incoming.altitude) : null,
    source,
  );
  setIfAllowed(next, sources, touched, "roastLevel", incoming.roastLevel, source);
  setIfAllowed(next, sources, touched, "harvestDate", incoming.harvestDate, source);
  setIfAllowed(next, sources, touched, "notes", incoming.tastingNotes, source);
  setIfAllowed(next, sources, touched, "decafProcess", incoming.decafProcess, source);
  setIfAllowed(next, sources, touched, "species", incoming.species, source);

  if (
    typeof incoming.decaf === "boolean" &&
    !touched.has("decaf") &&
    sources.decaf !== "user" &&
    !(source === "web" && sources.decaf === "bag")
  ) {
    next.decaf = incoming.decaf;
    sources.decaf = source;
  }

  if (source === "bag") {
    if (
      typeof incoming.weight === "number" &&
      Number.isFinite(incoming.weight) &&
      incoming.weight > 0 &&
      !touched.has("weight") &&
      sources.weight !== "user"
    ) {
      next.weight = String(Math.round(incoming.weight));
      sources.weight = "bag";
    }

    if (!touched.has("roastDate") && sources.roastDate !== "user") {
      if (incoming.roastDate) {
        next.roastDate = incoming.roastDate;
        sources.roastDate = "bag";
      } else if (sources.roastDate !== "bag") {
        // Do not leave an untouched today() default pretending a roast date was read.
        next.roastDate = "";
      }
    }

    setIfAllowed(next, sources, touched, "farmStory", incoming.bagNotes, source);
  } else {
    // Rich roaster page context may replace an untouched bag blurb on farmStory.
    setIfAllowed(next, sources, touched, "farmStory", incoming.farmStory, source, true);
    setIfAllowed(next, sources, touched, "producerNotes", incoming.producerNotes, source);
    setIfAllowed(
      next,
      sources,
      touched,
      "roasterRecipeNotes",
      incoming.roasterRecipe?.notes ?? null,
      source,
    );
  }

  return { values: next, fieldSources: sources };
}

export function bagFormReducer(state: BagFormState, action: BagFormAction): BagFormState {
  if (action.type === "edit") {
    const nextValues = { ...state.values, [action.field]: action.value };
    if (action.field === "frozen") {
      return { ...state, values: nextValues };
    }
    const nextTouched = new Set(state.touched);
    nextTouched.add(action.field);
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
