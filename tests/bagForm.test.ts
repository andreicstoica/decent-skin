import { beforeEach, describe, expect, test } from "vitest";
import {
  DRAFT_KEY,
  bagFormReducer,
  buildBagDossier,
  buildBatchInput,
  buildLookupQuery,
  initBagFormState,
  mergeReadWarnings,
  readBagDraft,
} from "../src/api/bagForm.ts";

beforeEach(() => {
  sessionStorage.clear();
});

describe("bagFormReducer & state helpers", () => {
  test("edit marks field touched as user and leaves frozen out of touched", () => {
    const initial = initBagFormState({});
    let next = bagFormReducer(initial, { type: "edit", field: "frozen", value: true });
    expect(next.values.frozen).toBe(true);
    expect(next.touched.size).toBe(0);

    next = bagFormReducer(next, { type: "edit", field: "roaster", value: "Sey" });
    expect(next.values.roaster).toBe("Sey");
    expect(next.touched.has("roaster")).toBe(true);
    expect(next.fieldSources.roaster).toBe("user");
  });

  test("second web lookup replaces stale sources and recipe instead of retaining old match", () => {
    let state = initBagFormState({});
    state = bagFormReducer(state, {
      type: "apply",
      source: "web",
      model: "gemini-2.5-flash",
      lookedUpAt: "2026-12-08T10:00:00.000Z",
      roasterRecipe: { dose: 18, yield: 40, notes: "Old recipe." },
      sources: [{ title: "Old Roaster", url: "https://old.example.com/coffee" }],
      incoming: { country: "Colombia", farmStory: "Old story." },
    });
    expect(state.dossierMeta.sources).toHaveLength(1);
    expect(state.dossierMeta.roasterRecipe?.dose).toBe(18);

    // Re-lookup with match: "none" clears previous sources and recipe numbers cleanly.
    state = bagFormReducer(state, {
      type: "apply",
      source: "web",
      model: "gemini-2.5-flash",
      lookedUpAt: "2026-12-08T10:05:00.000Z",
      roasterRecipe: null,
      sources: [],
      incoming: {},
    });
    expect(state.dossierMeta.sources).toEqual([]);
    expect(state.dossierMeta.roasterRecipe).toBeNull();
  });

  test("readBagDraft ignores corrupted JSON and sanitizes unsafe dossier URLs", () => {
    sessionStorage.setItem(DRAFT_KEY, "{not-valid-json");
    expect(readBagDraft()).toBeNull();

    sessionStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        values: { roaster: "La Cabra", name: 123, decaf: true, frozen: true },
        touched: ["roaster", "notAField", "frozen"],
        fieldSources: { roaster: "user", evil: "bag", frozen: "user" },
        dossier: {
          schema: 1,
          farmStory: "Washed Huila.",
          sources: [
            { title: "Bad", url: "http://insecure.example.com" },
            { title: "Good", url: "https://lacabra.com/lot" },
          ],
        },
      }),
    );

    const draft = readBagDraft();
    expect(draft).not.toBeNull();
    expect(draft?.values.roaster).toBe("La Cabra");
    expect(draft?.values.name).toBe("");
    expect(draft?.values.decaf).toBe(true);
    expect(draft?.values.frozen).toBe(true);
    expect(draft?.touched).toEqual(["roaster"]);
    expect(draft?.fieldSources).toEqual({ roaster: "user" });
    expect(draft?.dossier?.sources).toEqual([{ title: "Good", url: "https://lacabra.com/lot" }]);
  });

  test("mergeReadWarnings deduplicates roast date warning and helpers build clean payloads", () => {
    expect(mergeReadWarnings(["Roast date unreadable on foil"], false, false)).toEqual([
      "Roast date unreadable on foil",
    ]);
    expect(mergeReadWarnings(["Label cropped"], false, false)).toEqual([
      "Label cropped",
      "Roast date wasn’t read — add it from the bag if printed.",
    ]);
    expect(mergeReadWarnings(["Label cropped"], true, false)).toEqual(["Label cropped"]);

    let state = initBagFormState({});
    state = bagFormReducer(state, { type: "edit", field: "roaster", value: " Sey " });
    state = bagFormReducer(state, { type: "edit", field: "variety", value: "Pink Bourbon, Gesha" });
    state = bagFormReducer(state, { type: "edit", field: "harvestDate", value: "2026" });
    state = bagFormReducer(state, { type: "edit", field: "farmStory", value: "Huila farm." });

    expect(buildLookupQuery(state.values)).toEqual({
      roaster: "Sey",
      variety: ["Pink Bourbon", "Gesha"],
      harvestDate: "2026",
    });
    expect(buildBatchInput(state.values, 250, "2026-12-01")).toEqual({
      roastDate: "2026-12-01",
      roastLevel: undefined,
      harvestDate: "2026",
      weight: 250,
      frozen: undefined,
    });
    expect(buildBagDossier(state)).toMatchObject({
      schema: 1,
      farmStory: "Huila farm.",
    });
  });
});
