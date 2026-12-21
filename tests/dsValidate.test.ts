import fs from "node:fs";
import os from "node:os";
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

  test("catches JSX expression className, template literals, replaces, style tokens, and arrow-function attributes via AST", async () => {
    const design = loadDesignSystem(rootDir);
    const metas = await loadComponentMetas(rootDir, design.componentDirs);

    const source = `
      export function AstCases({ go, extra }: { go: () => void; extra: string }) {
        return (
          <div>
            <input type={"range"} min={0} max={10} />
            <BackButton className={"rogue"}>Back</BackButton>
            <BackButton className={\`rogue \${extra}\`}>Back</BackButton>
            <BackButton onClick={() => go()} className="rogue">Back</BackButton>
            <div className={\`bg-red-500 \${extra}\`} style={{ color: "var(--typo)" }} />
            <div style={{ color: "var(--fg)" }} />
          </div>
        );
      }
    `;
    const diags = validateTsxFile(source, "src/views/AstCases.tsx", design, [], metas);

    expect(diags.some((d) => d.rule === "replaces-element" && d.message.includes("NumberSlider"))).toBe(true);
    expect(diags.filter((d) => d.rule === "disallowed-class" && d.message.includes('"rogue"'))).toHaveLength(3);
    expect(diags.some((d) => d.rule === "tailwind-palette" && d.snippet === "bg-red-500")).toBe(true);
    expect(diags.some((d) => d.rule === "unknown-token" && d.snippet === "var(--typo)")).toBe(true);
    expect(diags.filter((d) => d.rule === "deprecated-token" && d.snippet === "var(--fg)")).toHaveLength(1);
  });

  test("enforces maxPerView via AST", () => {
    const design = loadDesignSystem(rootDir);
    const metas = [
      {
        relDir: "src/components/ui",
        baseName: "PrimaryCta",
        meta: {
          component: "PrimaryCta",
          whenNotToUse: [],
          limits: { maxPerView: { prop: "variant", value: "primary", max: 1 } },
          example: '<PrimaryCta variant="primary" />',
        },
      },
    ];
    const source = `
      export function View() {
        return (
          <div>
            <PrimaryCta variant="primary" onClick={() => {}} />
            <PrimaryCta variant={"primary"} />
          </div>
        );
      }
    `;
    const diags = validateTsxFile(source, "src/views/View.tsx", design, [], metas);
    expect(diags.some((d) => d.rule === "component-limit" && d.snippet === 'maxPerView:PrimaryCta (variant="primary")')).toBe(true);
  });

  test("reports missing-meta and kitchen-sink-coverage for .tsx files in componentDirs without .meta.ts", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ds-validate-missing-meta-"));
    try {
      fs.mkdirSync(path.join(tmpDir, "src/styles"), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, "src/components/ui"), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, "src/kitchen-sink"), { recursive: true });
      fs.copyFileSync(path.join(rootDir, "DESIGN.md"), path.join(tmpDir, "DESIGN.md"));
      fs.copyFileSync(path.join(rootDir, "src/styles/tokens.css"), path.join(tmpDir, "src/styles/tokens.css"));
      fs.writeFileSync(
        path.join(tmpDir, "src/components/ui/OrphanWidget.tsx"),
        "export function OrphanWidget() { return <div />; }\n",
        "utf8",
      );
      fs.writeFileSync(
        path.join(tmpDir, "src/kitchen-sink/ComponentsSection.tsx"),
        "// import { OrphanWidget } from '../components/ui/OrphanWidget';\nexport function ComponentsSection() { return <div />; }\n",
        "utf8",
      );

      const diags = await validateRepo(tmpDir);
      const missingMeta = diags.find(
        (d) => d.rule === "missing-meta" && d.file === "src/components/ui/OrphanWidget.tsx",
      );
      expect(missingMeta).toBeDefined();
      expect(missingMeta?.neverBaseline).toBe(true);

      const missingKs = diags.find(
        (d) => d.rule === "kitchen-sink-coverage" && d.snippet === "src/components/ui/OrphanWidget.tsx",
      );
      expect(missingKs).toBeDefined();
      expect(missingKs?.neverBaseline).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test("catches raw-icon-import, bare HSL custom properties, control outlines, and default-closed DS props", async () => {
    const design = loadDesignSystem(rootDir);
    const metas = await loadComponentMetas(rootDir, design.componentDirs);
    const tsx = `
      import { IconMoon } from "@tabler/icons-react";
      export function Sample() {
        return (
          <div>
            <IconMoon />
            <ProgressBar className="rogue" style={{ padding: 4 }} label="x" value="1" fraction={0.5} />
            <NumberStepper className="rogue" />
          </div>
        );
      }
    `;
    const tsxDiags = validateTsxFile(tsx, "src/views/Sample.tsx", design, [], metas);
    expect(tsxDiags.some((d) => d.rule === "raw-icon-import")).toBe(true);
    expect(tsxDiags.some((d) => d.rule === "disallowed-class" && d.snippet === '<ProgressBar className="rogue">')).toBe(true);
    expect(tsxDiags.some((d) => d.rule === "disallowed-style" && d.snippet === "<ProgressBar style={{ padding }}>")).toBe(true);
    expect(tsxDiags.some((d) => d.rule === "disallowed-class" && d.snippet === '<NumberStepper className="rogue">')).toBe(true);

    const css = `
      .card { --sneaky: 28 94% 54%; }
      .fav { border-bottom: 1px solid hsl(var(--border-default)); }
      .settings .seg__b--on { background: hsl(var(--surface-selected)); }
    `;
    const cssDiags = validateCssFile(css, "src/views/Sample.css", design, [], new Set());
    expect(cssDiags.some((d) => d.rule === "raw-color" && d.snippet === "--sneaky: 28 94% 54%")).toBe(true);
    expect(cssDiags.some((d) => d.rule === "control-outline")).toBe(true);
    expect(cssDiags.some((d) => d.rule === "control-state-override")).toBe(true);
  });
});
