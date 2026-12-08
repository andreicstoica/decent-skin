import { describe, expect, test } from "vitest";
import {
  findMatchingBean,
  formatAltitude,
  mergeBagExtras,
  parseAltitudeInput,
  readBagDossier,
  safeExternalUrl,
  sourceHostname,
  type BagDossier,
} from "../src/api/bagDossier.ts";
import { applyBagResult } from "../src/api/bagLookup.ts";
import type { BagFormField, BagFormValues } from "../src/api/bagForm.ts";
import type { BeanWithBatches } from "../src/api/useBeans.ts";

const baseValues = (): BagFormValues => ({
  roaster: "",
  name: "",
  country: "",
  region: "",
  producer: "",
  processing: "",
  variety: "",
  altitude: "",
  roastLevel: "",
  roastDate: "2026-12-08",
  harvestDate: "",
  weight: "250",
  notes: "",
  decaf: false,
  decafProcess: "",
  species: "",
  frozen: false,
  farmStory: "",
  producerNotes: "",
  roasterRecipeNotes: "",
});

describe("bagDossier helpers", () => {
  test("readBagDossier and mergeBagExtras preserve unrelated extras keys", () => {
    const existing = { dye2: { color: "cobalt" }, externalId: "abc" };
    const dossier: BagDossier = {
      schema: 1,
      lookedUpAt: "2026-12-08T12:00:00.000Z",
      model: "gemini-2.5-flash",
      farmStory: "Highland cooperative.",
      sources: [{ title: "Roaster", url: "https://example.com/coffee" }],
    };

    const merged = mergeBagExtras(existing, dossier);
    expect(merged).toMatchObject({
      dye2: { color: "cobalt" },
      externalId: "abc",
      cubby: dossier,
    });
    expect(readBagDossier(merged)).toEqual(dossier);

    const cleared = mergeBagExtras(merged, null);
    expect(cleared).toEqual(existing);
    expect(mergeBagExtras({ cubby: dossier }, null)).toBeNull();
  });

  test("parseAltitudeInput and formatAltitude normalize meter ranges including low elevations", () => {
    expect(parseAltitudeInput("1800-2100m")).toEqual([1800, 2100]);
    expect(parseAltitudeInput("2,050 – 1,850")).toEqual([1850, 2050]);
    expect(parseAltitudeInput("150-300m")).toEqual([150, 300]);
    expect(parseAltitudeInput("1950")).toEqual([1950, 1950]);
    expect(parseAltitudeInput("unknown")).toBeNull();
    expect(formatAltitude([1800, 2100])).toBe("1800–2100");
    expect(formatAltitude([1950, 1950])).toBe("1950");
  });

  test("safeExternalUrl allows only public https URLs and extracts clean hostnames", () => {
    expect(safeExternalUrl("https://www.lacabra.com/coffee")).toBe("https://www.lacabra.com/coffee");
    expect(sourceHostname("https://www.lacabra.com/coffee")).toBe("lacabra.com");
    expect(safeExternalUrl("http://lacabra.com/coffee")).toBeNull();
    expect(safeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(safeExternalUrl("https://user:pw@lacabra.com/")).toBeNull();
    expect(safeExternalUrl("https://localhost:8080/x")).toBeNull();
    expect(safeExternalUrl("https://roaster.local/x")).toBeNull();
    expect(safeExternalUrl("https://192.168.1.50/x")).toBeNull();
    expect(safeExternalUrl("https://[::1]/x")).toBeNull();
    expect(safeExternalUrl("https://intranet/x")).toBeNull();
  });

  test("findMatchingBean matches collapsed case-insensitive roaster and coffee name", () => {
    const items: BeanWithBatches[] = [
      { bean: { id: "b1", roaster: "  September ", name: "Neon  Sorbet" }, batches: [] },
    ];
    expect(findMatchingBean(items, "september", "neon sorbet")?.bean.id).toBe("b1");
    expect(findMatchingBean(items, "Sey", "Neon Sorbet")).toBeNull();
  });
});

describe("applyBagResult precedence", () => {
  test("never overwrites user-touched fields (even when cleared), and bag beats web", () => {
    const start = baseValues();
    start.roastDate = "2026-12-03";
    start.region = "";
    const touched = new Set<BagFormField>(["roastDate", "region"]);

    const afterBag = applyBagResult(
      start,
      touched,
      { roastDate: "user", region: "user" },
      {
        roaster: "Sey",
        name: "Worka",
        region: "Gedeb",
        processing: "Washed",
        variety: ["74110"],
        altitude: [2000, 2150],
        weight: 250,
        roastDate: null,
        bagNotes: "Short blurb from bag.",
      },
      "bag",
    );

    expect(afterBag.values.roaster).toBe("Sey");
    expect(afterBag.values.roastDate).toBe("2026-12-03");
    expect(afterBag.values.region).toBe("");
    expect(afterBag.values.processing).toBe("Washed");
    expect(afterBag.values.altitude).toBe("2000–2150");
    expect(afterBag.values.farmStory).toBe("Short blurb from bag.");

    const afterWeb = applyBagResult(
      afterBag.values,
      touched,
      afterBag.fieldSources,
      {
        country: "Ethiopia",
        region: "Yirgacheffe",
        processing: "Natural",
        variety: ["Heirloom"],
        altitude: [1800, 1900],
        producer: "Worka Sakaro",
        farmStory: "Detailed roaster page origin story.",
        producerNotes: "Washed at 2100m.",
        roasterRecipe: { notes: "Pull at 93C." },
      },
      "web",
    );

    expect(afterWeb.values.country).toBe("Ethiopia");
    expect(afterWeb.values.producer).toBe("Worka Sakaro");
    expect(afterWeb.values.region).toBe("");
    expect(afterWeb.values.processing).toBe("Washed");
    expect(afterWeb.values.variety).toBe("74110");
    expect(afterWeb.values.altitude).toBe("2000–2150");
    expect(afterWeb.values.farmStory).toBe("Detailed roaster page origin story.");
    expect(afterWeb.values.producerNotes).toBe("Washed at 2100m.");
    expect(afterWeb.values.roasterRecipeNotes).toBe("Pull at 93C.");
  });

  test("clears untouched today() roast date when bag scan could not read one", () => {
    const start = baseValues();
    const res = applyBagResult(
      start,
      new Set<BagFormField>(),
      {},
      { roaster: "La Cabra", name: "El Vergel", roastDate: null },
      "bag",
    );
    expect(res.values.roastDate).toBe("");
  });
});
