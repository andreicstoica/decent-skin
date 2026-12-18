import { describe, expect, test } from "vitest";
import {
  buildAnnotationsPayload,
  isAnnotationsDirty,
  otherTasteExtras,
  ratingEditorKey,
  readTasteSelection,
  toggleTaste,
} from "../src/api/shotAnnotations.ts";
import type { Annotations } from "../src/api/useShots.ts";

describe("shotAnnotations", () => {
  test("ratingEditorKey ignores sync keys and treats null/blank taste as absent", () => {
    const a: Annotations = { enjoyment: 7, extras: { acidity: "High", visualizerId: "v1" } };
    const b: Annotations = { enjoyment: 7, extras: { acidity: "High", body: null, clarity: "  " } };
    const c: Annotations = { enjoyment: 7, extras: { acidity: "High", uploaded_to_decent: true } };
    expect(ratingEditorKey("s1", a)).toBe(ratingEditorKey("s1", b));
    expect(ratingEditorKey("s1", a)).toBe(ratingEditorKey("s1", c));
  });

  test("readTasteSelection keeps only non-empty vocabulary entries", () => {
    expect(
      readTasteSelection({
        acidity: " Right ",
        body: "",
        clarity: null,
        visualizerId: "vis-1",
        custom: "floral",
      }),
    ).toEqual({ acidity: "Right" });
  });

  test("otherTasteExtras excludes sync and vocabulary keys", () => {
    expect(
      otherTasteExtras({
        acidity: "High",
        visualizerId: "vis-1",
        uploaded_to_decent: true,
        decent_upload_rejected: false,
        customNote: "floral",
        extractionScore: 9,
        blank: "   ",
      }),
    ).toEqual([
      { key: "customNote", label: "customNote", value: "floral" },
      { key: "extractionScore", label: "extractionScore", value: "9" },
    ]);
  });

  test("toggleTaste adds, switches, and cleanly clears unsaved taste chips", () => {
    const saved: Annotations = {};
    const added = toggleTaste(saved, saved, "acidity", "Low");
    expect(added).toEqual({ extras: { acidity: "Low" } });
    expect(isAnnotationsDirty(added, saved)).toBe(true);

    const switched = toggleTaste(added, saved, "acidity", "High");
    expect(switched).toEqual({ extras: { acidity: "High" } });

    const cleared = toggleTaste(switched, saved, "acidity", "High");
    expect(cleared).toEqual({});
    expect(isAnnotationsDirty(cleared, saved)).toBe(false);
    expect(buildAnnotationsPayload(cleared, saved)).toEqual({});
  });

  test("clearing a saved taste chip emits null while preserving other extras", () => {
    const saved: Annotations = {
      enjoyment: 8,
      extras: { acidity: "High", visualizerId: "vis-1", customNote: "floral" },
    };
    const cleared = toggleTaste(saved, saved, "acidity", "High");
    expect(cleared).toEqual({
      enjoyment: 8,
      extras: { acidity: null, visualizerId: "vis-1", customNote: "floral" },
    });
    expect(isAnnotationsDirty(cleared, saved)).toBe(true);
    expect(buildAnnotationsPayload(cleared, saved)).toEqual({
      enjoyment: 8,
      extras: { acidity: null, visualizerId: "vis-1", customNote: "floral" },
    });
  });

  test("buildAnnotationsPayload omits extras when neither saved nor draft has extras", () => {
    expect(buildAnnotationsPayload({ espressoNotes: "juicy" }, {})).toEqual({
      espressoNotes: "juicy",
    });
  });

  test("isAnnotationsDirty ignores null vs empty notes and NaN numbers", () => {
    expect(isAnnotationsDirty({ espressoNotes: null, drinkTds: Number.NaN }, {})).toBe(false);
    expect(isAnnotationsDirty({ espressoNotes: "sweet" }, {})).toBe(true);
    expect(isAnnotationsDirty({ drinkTds: 1.4 }, {})).toBe(true);
  });
});
