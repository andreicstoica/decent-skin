import path from "node:path";
import { describe, expect, test } from "vitest";
import { loadDesignSystem } from "../scripts/ds-design.ts";
import {
  applyBaseline,
  baselineKey,
  loadComponentMetas,
  validateCssFile,
  validateRepo,
  validateTsxFile,
} from "../scripts/ds-validate.ts";

const rootDir = path.resolve(import.meta.dirname, "..");

describe("ds-validate", () => {
  test("passes on the repository with zero theme drift", async () => {
    const diagnostics = await validateRepo(rootDir);
    expect(diagnostics.filter((d) => d.rule === "theme-drift")).toEqual([]);
  });

  test("flags deprecated tokens, unknown tokens, raw colors, and raw font sizes in CSS", () => {
    const design = loadDesignSystem(rootDir);
    const diags = validateCssFile(
      `
      .sample {
        color: hsl(var(--fg));
        border-color: hsl(var(--does-not-exist));
        background: #272727;
        font-size: 14px;
      }
      `,
      "src/views/Sample.css",
      design,
      [],
      new Set(),
    );
    expect(diags.some((d) => d.rule === "deprecated-token" && d.message.includes("--content-primary"))).toBe(true);
    expect(diags.some((d) => d.rule === "unknown-token" && d.message.includes("--does-not-exist"))).toBe(true);
    expect(diags.some((d) => d.rule === "raw-color")).toBe(true);
    expect(diags.some((d) => d.rule === "raw-font-size" && d.message.includes("--text-body"))).toBe(true);
  });

  test("enforces component metadata (replaces, limits, allowedClasses, allowedStyles) at call sites", async () => {
    const design = loadDesignSystem(rootDir);
    const metas = await loadComponentMetas(rootDir, design.componentDirs);

    const badCaller = `
      export function Demo() {
        return (
          <div>
            <input type="range" min={0} max={10} />
            <BackButton className="custom-pad" style={{ padding: 12 }}>
              Return to the very long shots list view
            </BackButton>
          </div>
        );
      }
    `;
    const diags = validateTsxFile(badCaller, "src/views/Demo.tsx", design, [], metas);
    expect(diags.some((d) => d.rule === "replaces-element" && d.message.includes("NumberSlider"))).toBe(true);
    expect(diags.some((d) => d.rule === "disallowed-class" && d.message.includes("custom-pad"))).toBe(true);
    expect(diags.some((d) => d.rule === "disallowed-style" && d.message.includes("padding"))).toBe(true);
    expect(diags.some((d) => d.rule === "component-limit" && d.message.includes("max 24"))).toBe(true);

    // Inside NumberSlider.tsx itself, <input type="range"> is allowed
    const ownSlider = validateTsxFile(
      `<input type="range" min={0} max={10} />`,
      "src/components/ui/NumberSlider.tsx",
      design,
      [],
      metas,
    );
    expect(ownSlider.some((d) => d.rule === "replaces-element")).toBe(false);
  });

  test("tracks baseline counts by file+rule+snippet and reports stale entries", () => {
    const diag = {
      file: "src/views/Sample.css",
      line: 10,
      rule: "raw-font-size",
      snippet: "font-size: 14px",
      message: "Raw font-size 14px",
    };
    const key = baselineKey(diag);
    const baseline = { [key]: 1 };

    // Same count passes
    expect(applyBaseline([diag], baseline).failures).toEqual([]);
    // Second occurrence in same file fails
    expect(applyBaseline([diag, { ...diag, line: 20 }], baseline).failures).toHaveLength(1);
    // Fixed occurrence is flagged as stale and pruned from nextBaseline
    const pruned = applyBaseline([], baseline);
    expect(pruned.staleKeys).toEqual([key]);
    expect(pruned.nextBaseline).toEqual({});
  });
});
