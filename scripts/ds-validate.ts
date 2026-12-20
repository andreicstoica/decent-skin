import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import postcss from "postcss";
import type { ComponentMeta } from "../src/components/ui/meta.ts";
import {
  generateTokensCss,
  getCanonicalTokenNames,
  getDeprecatedTokenMap,
  loadDesignSystem,
  resolvePrimitive,
  type DesignSystem,
} from "./ds-design.ts";
import { TOKENS_REL_PATH } from "./ds-theme.ts";

export interface Diagnostic {
  file: string;
  line: number;
  rule: string;
  snippet: string;
  message: string;
  neverBaseline?: boolean;
}

export type Baseline = Record<string, number>;

const BASELINE_FILE = "ds-baseline.json";

const RAW_COLOR_RE = /#[0-9a-fA-F]{3,8}\b|\brgba?\s*\([^)]+\)|\bhsla?\s*\(\s*[-+.\d][^)]*\)/g;
const TW_PALETTE_RE =
  /\b(?:bg|text|border|ring|fill|stroke)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/g;
const TW_ARBITRARY_RE = /\b[a-z]+-\[[^\]]+\]/g;

interface Oklch {
  L: number;
  C: number;
  H: number;
}

function hslToSrgb(h: number, s: number, l: number): [number, number, number] {
  const sn = s / 100;
  const ln = l / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = ln - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [r + m, g + m, b + m];
}

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function srgbToOklch(r: number, g: number, b: number): Oklch {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.hypot(a, bb);
  const H = ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360;
  return { L, C, H };
}

function parseColorToOklch(raw: string): Oklch | null {
  const hex = raw.trim().match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
  if (hex) {
    const h = hex[1]!;
    const full =
      h.length === 3 ? `${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}` : h;
    const r = parseInt(full.slice(0, 2), 16) / 255;
    const g = parseInt(full.slice(2, 4), 16) / 255;
    const b = parseInt(full.slice(4, 6), 16) / 255;
    return srgbToOklch(r, g, b);
  }
  const rgb = raw
    .trim()
    .match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/i);
  if (rgb) {
    return srgbToOklch(Number(rgb[1]) / 255, Number(rgb[2]) / 255, Number(rgb[3]) / 255);
  }
  const hsl = raw
    .trim()
    .match(/^(?:hsla?\(\s*)?(\d+(?:\.\d+)?)\s*,?\s+(\d+(?:\.\d+)?)%\s*,?\s+(\d+(?:\.\d+)?)%/i);
  if (hsl) {
    return srgbToOklch(...hslToSrgb(Number(hsl[1]), Number(hsl[2]), Number(hsl[3])));
  }
  return null;
}

interface ColorRoleEntry {
  name: string;
  oklch: Oklch;
}

function buildColorPalette(design: DesignSystem): ColorRoleEntry[] {
  const entries: ColorRoleEntry[] = [];
  for (const [name, mv] of Object.entries(design.roles.color)) {
    for (const mode of ["light", "dark"] as const) {
      const ref = mv[mode];
      if (!ref) continue;
      const resolved = resolvePrimitive(design, ref);
      const oklch = parseColorToOklch(resolved);
      if (oklch) entries.push({ name: `--${name}`, oklch });
    }
  }
  return entries;
}

function suggestColorRole(raw: string, palette: ColorRoleEntry[]): string {
  const target = parseColorToOklch(raw);
  if (!target) return "Use a semantic color role from DESIGN.md.";
  const matches = new Set<string>();
  for (const entry of palette) {
    const dL = Math.abs(entry.oklch.L - target.L);
    const dC = Math.abs(entry.oklch.C - target.C);
    let dH = Math.abs(entry.oklch.H - target.H);
    if (dH > 180) dH = 360 - dH;
    const gray = entry.oklch.C < 0.02 && target.C < 0.02;
    if (dL <= 0.02 && dC <= 0.02 && (gray || dH <= 10)) {
      matches.add(entry.name);
    }
  }
  const list = [...matches];
  if (list.length === 1) {
    return `${raw} matches ${list[0]}: use hsl(var(${list[0]}))`;
  }
  if (list.length > 1) {
    return `${raw} matches multiple roles (${list.join(", ")}): choose by job in DESIGN.md`;
  }
  return `Raw color ${raw}: use a semantic color role from DESIGN.md`;
}

export async function loadComponentMetas(
  rootDir: string,
  componentDirs: string[],
): Promise<Array<{ meta: ComponentMeta; relDir: string; baseName: string }>> {
  const results: Array<{ meta: ComponentMeta; relDir: string; baseName: string }> = [];
  for (const relDir of componentDirs) {
    const absDir = path.join(rootDir, relDir);
    if (!fs.existsSync(absDir)) continue;
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith(".meta.ts")) continue;
      const fullPath = path.join(absDir, entry.name);
      const mod = (await import(pathToFileURL(fullPath).href)) as Record<string, unknown>;
      for (const value of Object.values(mod)) {
        if (value && typeof value === "object" && "component" in value && "whenNotToUse" in value) {
          results.push({
            meta: value as ComponentMeta,
            relDir,
            baseName: entry.name.replace(/\.meta\.ts$/, ""),
          });
        }
      }
    }
  }
  return results;
}

function stripCssComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
}

function stripJsComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:\\])\/\/[^\n]*/g, "$1");
}

function isAllowedRawColorSelector(selector: string, relPath: string): boolean {
  if (relPath === TOKENS_REL_PATH) return true;
  if (relPath !== "src/index.css") return false;
  return selector
    .split(",")
    .map((p) => p.trim())
    .every((part) => part === ".scrim" || /^\.sleep\b/.test(part) || /^\.sleep__/.test(part));
}

function collectLocalCssVars(source: string): Set<string> {
  const vars = new Set<string>();
  const re = /(--[a-zA-Z0-9_-]+)\s*:/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source)) !== null) {
    vars.add(m[1]!);
  }
  return vars;
}

export function validateCssFile(
  source: string,
  relPath: string,
  design: DesignSystem,
  palette: ColorRoleEntry[],
  globalLocalVars: Set<string>,
): Diagnostic[] {
  if (relPath === TOKENS_REL_PATH) return [];
  const diagnostics: Diagnostic[] = [];
  const cleaned = stripCssComments(source);
  const canonical = getCanonicalTokenNames(design);
  const deprecated = getDeprecatedTokenMap(design);
  const localVars = new Set([...globalLocalVars, ...collectLocalCssVars(cleaned)]);

  const textValueToToken = new Map<string, string>();
  for (const [k, v] of Object.entries(design.roles.text)) {
    textValueToToken.set(v.trim(), `--${k}`);
  }

  const root = postcss.parse(cleaned, { from: relPath });
  root.walkDecls((decl) => {
    const line = decl.source?.start?.line ?? 1;
    const selector = decl.parent?.type === "rule" ? decl.parent.selector : "";
    const { prop, value } = decl;

    if (!isAllowedRawColorSelector(selector, relPath)) {
      for (const match of value.matchAll(RAW_COLOR_RE)) {
        const raw = match[0];
        diagnostics.push({
          file: relPath,
          line,
          rule: "raw-color",
          snippet: `${prop}: ${raw}`,
          message: suggestColorRole(raw, palette),
        });
      }
    }

    const varRe = /var\(\s*(--[a-zA-Z0-9_-]+)/g;
    for (const match of value.matchAll(varRe)) {
      const token = match[1]!;
      const replacement = deprecated.get(token);
      if (replacement) {
        diagnostics.push({
          file: relPath,
          line,
          rule: "deprecated-token",
          snippet: `var(${token})`,
          message: `Token ${token} is deprecated in DESIGN.md: use var(${replacement})`,
        });
      } else if (!canonical.has(token) && !localVars.has(token)) {
        diagnostics.push({
          file: relPath,
          line,
          rule: "unknown-token",
          snippet: `var(${token})`,
          message: `Token ${token} is not defined in DESIGN.md`,
        });
      }
    }

    if (prop === "font-size" && /^\d+(?:\.\d+)?px$/.test(value.trim())) {
      const trimmed = value.trim();
      const suggested = textValueToToken.get(trimmed);
      diagnostics.push({
        file: relPath,
        line,
        rule: "raw-font-size",
        snippet: `font-size: ${trimmed}`,
        message: suggested
          ? `Raw font-size ${trimmed} matches ${suggested}: use var(${suggested})`
          : `Raw font-size ${trimmed}: use a --text-* token from DESIGN.md`,
      });
    }
  });

  return diagnostics;
}

function lineOfIndex(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

export function validateTsxFile(
  source: string,
  relPath: string,
  design: DesignSystem,
  palette: ColorRoleEntry[],
  metas: Array<{ meta: ComponentMeta; relDir: string; baseName: string }>,
): Diagnostic[] {
  if (relPath.startsWith("src/dev/") || relPath === "src/components/QrModal.tsx") {
    return [];
  }
  const diagnostics: Diagnostic[] = [];
  const cleaned = stripJsComments(source);
  const deprecated = getDeprecatedTokenMap(design);

  const lines = cleaned.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = (lines[i] ?? "").replace(/data:image\/[^"'`\s)]+/g, "");
    for (const match of line.matchAll(RAW_COLOR_RE)) {
      const raw = match[0];
      diagnostics.push({
        file: relPath,
        line: i + 1,
        rule: "raw-color",
        snippet: raw,
        message: suggestColorRole(raw, palette),
      });
    }
    for (const match of line.matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)/g)) {
      const token = match[1]!;
      const replacement = deprecated.get(token);
      if (replacement) {
        diagnostics.push({
          file: relPath,
          line: i + 1,
          rule: "deprecated-token",
          snippet: `var(${token})`,
          message: `Token ${token} is deprecated in DESIGN.md: use var(${replacement})`,
        });
      }
    }
  }

  // Tailwind palette / arbitrary value check (no @shadcn/lint)
  for (const match of cleaned.matchAll(/className\s*=\s*["']([^"']+)["']/g)) {
    const cls = match[1]!;
    const line = lineOfIndex(cleaned, match.index ?? 0);
    for (const m of cls.matchAll(TW_PALETTE_RE)) {
      diagnostics.push({
        file: relPath,
        line,
        rule: "tailwind-palette",
        snippet: m[0],
        message: `Tailwind palette class "${m[0]}" is not part of Cubby's CSS system; use shared classes and DESIGN.md tokens`,
      });
    }
    for (const m of cls.matchAll(TW_ARBITRARY_RE)) {
      diagnostics.push({
        file: relPath,
        line,
        rule: "arbitrary-value",
        snippet: m[0],
        message: `Arbitrary class "${m[0]}" is not allowed; use shared classes and DESIGN.md tokens`,
      });
    }
  }

  for (const { meta, relDir, baseName } of metas) {
    const compFile = `${relDir}/${baseName}.tsx`;
    const isOwnComponent = relPath === compFile;

    // 1. replaces: raw HTML elements at call sites
    if (!isOwnComponent && meta.replaces) {
      for (const spec of meta.replaces) {
        const attrMatch = spec.match(/^([a-zA-Z0-9_-]+)\[([a-zA-Z0-9_-]+)="([^"]+)"\]$/);
        if (attrMatch) {
          const [, tag, attr, val] = attrMatch;
          const tagRe = new RegExp(`<${tag}\\b[^>]*\\b${attr}\\s*=\\s*["']${val}["'][^>]*>`, "g");
          for (const m of cleaned.matchAll(tagRe)) {
            diagnostics.push({
              file: relPath,
              line: lineOfIndex(cleaned, m.index ?? 0),
              rule: "replaces-element",
              snippet: `<${tag} ${attr}="${val}">`,
              message: `Use <${meta.component}> instead of raw <${tag} ${attr}="${val}"> (example: ${meta.example})`,
            });
          }
        } else if (/^[a-zA-Z0-9_-]+$/.test(spec)) {
          const tagRe = new RegExp(`<${spec}\\b[^>]*>`, "g");
          for (const m of cleaned.matchAll(tagRe)) {
            diagnostics.push({
              file: relPath,
              line: lineOfIndex(cleaned, m.index ?? 0),
              rule: "replaces-element",
              snippet: `<${spec}>`,
              message: `Use <${meta.component}> instead of raw <${spec}> (example: ${meta.example})`,
            });
          }
        }
      }
    }

    // 2. Component call-site checks (limits, allowedClasses, allowedStyles)
    const callRe = new RegExp(`<${meta.component}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${meta.component}>)`, "g");
    let viewCount = 0;
    let lastCountLine = 1;

    for (const m of cleaned.matchAll(callRe)) {
      const attrs = m[1] ?? "";
      const inner = m[2] ?? "";
      const line = lineOfIndex(cleaned, m.index ?? 0);

      // maxLabelChars on literal string children
      if (meta.limits?.maxLabelChars !== undefined && inner) {
        const literal = inner.trim();
        if (literal && !literal.includes("{") && !literal.includes("<") && literal.length > meta.limits.maxLabelChars) {
          diagnostics.push({
            file: relPath,
            line,
            rule: "component-limit",
            snippet: `<${meta.component}>${literal}</${meta.component}>`,
            message: `${meta.component} label is ${literal.length} chars (max ${meta.limits.maxLabelChars}): shorten the label`,
          });
        }
      }

      // maxPerView
      if (meta.limits?.maxPerView) {
        const { prop, value } = meta.limits.maxPerView;
        const matches =
          !prop ||
          new RegExp(`\\b${prop}\\s*=\\s*["']${value ?? ""}["']`).test(attrs);
        if (matches) {
          viewCount++;
          lastCountLine = line;
        }
      }

      // allowedClasses
      if (meta.allowedClasses !== undefined) {
        const clsMatch = attrs.match(/\bclassName\s*=\s*["']([^"']+)["']/);
        if (clsMatch) {
          const tokens = clsMatch[1]!.trim().split(/\s+/).filter(Boolean);
          for (const tok of tokens) {
            if (!meta.allowedClasses.includes(tok)) {
              const allowedDesc =
                meta.allowedClasses.length > 0
                  ? `allowed: ${meta.allowedClasses.join(", ")}`
                  : "no custom classes allowed";
              diagnostics.push({
                file: relPath,
                line,
                rule: "disallowed-class",
                snippet: `<${meta.component} className="${tok}">`,
                message: `Class "${tok}" is not allowed on <${meta.component}> (${allowedDesc}). See ${relDir}/${baseName}.meta.ts`,
              });
            }
          }
        }
      }

      // allowedStyles
      if (meta.allowedStyles !== undefined) {
        const styleMatch = attrs.match(/\bstyle\s*=\s*\{\{([^}]+)\}\}/);
        if (styleMatch) {
          const keys = [...styleMatch[1]!.matchAll(/([a-zA-Z_$][a-zA-Z0-9_$]*)\s*:/g)].map((k) => k[1]!);
          for (const key of keys) {
            if (!meta.allowedStyles.includes(key)) {
              const allowedDesc =
                meta.allowedStyles.length > 0
                  ? `allowed: ${meta.allowedStyles.join(", ")}`
                  : "no inline styles allowed";
              diagnostics.push({
                file: relPath,
                line,
                rule: "disallowed-style",
                snippet: `<${meta.component} style={{ ${key} }}>`,
                message: `Inline style "${key}" is not allowed on <${meta.component}> (${allowedDesc}). See ${relDir}/${baseName}.meta.ts`,
              });
            }
          }
        }
      }
    }

    if (meta.limits?.maxPerView && viewCount > meta.limits.maxPerView.max) {
      const qualifier = meta.limits.maxPerView.prop
        ? ` (${meta.limits.maxPerView.prop}="${meta.limits.maxPerView.value}")`
        : "";
      diagnostics.push({
        file: relPath,
        line: lastCountLine,
        rule: "component-limit",
        snippet: `maxPerView:${meta.component}${qualifier}`,
        message: `Found ${viewCount} <${meta.component}>${qualifier} in file (max ${meta.limits.maxPerView.max}): keep at most ${meta.limits.maxPerView.max} per view`,
      });
    }
  }

  return diagnostics;
}

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

export function baselineKey(d: Pick<Diagnostic, "file" | "rule" | "snippet">): string {
  return `${d.file}|${d.rule}|${d.snippet}`;
}

export function loadBaseline(rootDir: string): Baseline {
  const p = path.join(rootDir, BASELINE_FILE);
  if (!fs.existsSync(p)) return {};
  return JSON.parse(fs.readFileSync(p, "utf8")) as Baseline;
}

export function saveBaseline(rootDir: string, baseline: Baseline): void {
  const sorted: Baseline = {};
  for (const key of Object.keys(baseline).sort()) {
    if (baseline[key]! > 0) sorted[key] = baseline[key]!;
  }
  fs.writeFileSync(path.join(rootDir, BASELINE_FILE), `${JSON.stringify(sorted, null, 2)}\n`, "utf8");
}

export async function validateRepo(
  rootDir: string,
  targetFiles?: string[],
): Promise<Diagnostic[]> {
  const design = loadDesignSystem(rootDir);
  const palette = buildColorPalette(design);
  const metas = await loadComponentMetas(rootDir, design.componentDirs);
  const diagnostics: Diagnostic[] = [];

  // Check generated theme freshness (always fails, never baselined)
  const expectedCss = generateTokensCss(design);
  const tokensPath = path.join(rootDir, TOKENS_REL_PATH);
  const actualCss = fs.existsSync(tokensPath) ? fs.readFileSync(tokensPath, "utf8") : "";
  if (actualCss !== expectedCss) {
    diagnostics.push({
      file: TOKENS_REL_PATH,
      line: 1,
      rule: "theme-drift",
      snippet: "tokens.css",
      message: `${TOKENS_REL_PATH} is out of date with DESIGN.md: run \`npm run ds:theme\``,
      neverBaseline: true,
    });
  }

  const indexCssPath = path.join(rootDir, "src/index.css");
  const globalLocalVars = fs.existsSync(indexCssPath)
    ? collectLocalCssVars(stripCssComments(fs.readFileSync(indexCssPath, "utf8")))
    : new Set<string>();

  const files = targetFiles
    ? targetFiles
    : walkFiles(path.join(rootDir, "src")).map((f) =>
        path.relative(rootDir, f).replaceAll(path.sep, "/"),
      );

  // Kitchen-sink completeness: every component in DESIGN.md's componentDirs
  // must be imported by src/kitchen-sink/ when that folder exists.
  const kitchenSinkDir = path.join(rootDir, "src/kitchen-sink");
  if (!targetFiles && fs.existsSync(kitchenSinkDir)) {
    const ksSource = walkFiles(kitchenSinkDir)
      .filter((f) => f.endsWith(".ts") || f.endsWith(".tsx"))
      .map((f) => fs.readFileSync(f, "utf8"))
      .join("\n");
    for (const { relDir, baseName, meta } of metas) {
      const importRe = new RegExp(`from\\s+["'][^"']*/${baseName}(?:\\.tsx?)?["']`);
      if (!importRe.test(ksSource)) {
        diagnostics.push({
          file: "src/kitchen-sink/ComponentsSection.tsx",
          line: 1,
          rule: "kitchen-sink-coverage",
          snippet: `${relDir}/${baseName}.tsx`,
          message: `Component ${meta.component} (${relDir}/${baseName}.tsx) is not imported in src/kitchen-sink/`,
          neverBaseline: true,
        });
      }
    }
  }

  for (const rel of files) {
    const abs = path.join(rootDir, rel);
    if (!fs.existsSync(abs)) continue;
    if (rel.endsWith(".css")) {
      diagnostics.push(...validateCssFile(fs.readFileSync(abs, "utf8"), rel, design, palette, globalLocalVars));
    } else if ((rel.endsWith(".tsx") || rel.endsWith(".ts")) && !rel.endsWith(".meta.ts")) {
      diagnostics.push(...validateTsxFile(fs.readFileSync(abs, "utf8"), rel, design, palette, metas));
    }
  }

  return diagnostics;
}

export function applyBaseline(
  diagnostics: Diagnostic[],
  baseline: Baseline,
  scopeFiles?: Set<string>,
): {
  failures: Diagnostic[];
  staleKeys: string[];
  nextBaseline: Baseline;
} {
  const counts = new Map<string, number>();
  const failures: Diagnostic[] = [];

  for (const d of diagnostics) {
    if (d.neverBaseline) {
      failures.push(d);
      continue;
    }
    const key = baselineKey(d);
    const seen = (counts.get(key) ?? 0) + 1;
    counts.set(key, seen);
    const allowed = baseline[key] ?? 0;
    if (seen > allowed) {
      failures.push(d);
    }
  }

  const staleKeys: string[] = [];
  const nextBaseline: Baseline = { ...baseline };
  for (const [key, allowed] of Object.entries(baseline)) {
    const file = key.split("|")[0] ?? "";
    if (scopeFiles && !scopeFiles.has(file)) continue;
    const actual = counts.get(key) ?? 0;
    if (actual < allowed) {
      staleKeys.push(key);
      if (actual === 0) delete nextBaseline[key];
      else nextBaseline[key] = actual;
    }
  }

  return { failures, staleKeys, nextBaseline };
}

function formatDiagnostic(d: Diagnostic): string {
  return `${d.file}:${d.line} ${d.rule} ${d.message}`;
}

function isUiFile(relPath: string): boolean {
  if (!relPath.startsWith("src/")) return false;
  if (relPath.startsWith("src/dev/")) return false;
  if (relPath.endsWith(".meta.ts")) return false;
  return relPath.endsWith(".css") || relPath.endsWith(".tsx") || relPath.endsWith(".ts");
}

function runOxlintOnFile(rootDir: string, relPath: string): string[] {
  if (!relPath.endsWith(".ts") && !relPath.endsWith(".tsx")) return [];
  try {
    execFileSync("npx", ["oxlint", relPath], { cwd: rootDir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    return [];
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string };
    return `${e.stdout ?? ""}\n${e.stderr ?? ""}`
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
  }
}

async function main() {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const args = new Set(process.argv.slice(2));
  const isCi = args.has("--ci");
  const isHook = args.has("--hook");
  const isUpdateBaseline = args.has("--update-baseline");

  if (isHook) {
    const stdin = fs.readFileSync(0, "utf8").trim();
    if (!stdin) process.exit(0);
    let filePath = "";
    try {
      const payload = JSON.parse(stdin) as { tool_input?: { file_path?: string } };
      filePath = payload.tool_input?.file_path ?? "";
    } catch {
      process.exit(0);
    }
    if (!filePath) process.exit(0);
    const rel = path.relative(rootDir, path.resolve(rootDir, filePath)).replaceAll(path.sep, "/");
    if (!isUiFile(rel) && rel !== "DESIGN.md") process.exit(0);

    const targetFiles = rel === "DESIGN.md" ? [] : [rel];
    const diagnostics = await validateRepo(rootDir, targetFiles);
    const baseline = loadBaseline(rootDir);
    const scope = new Set(targetFiles);
    const { failures, nextBaseline } = applyBaseline(diagnostics, baseline, scope);
    const lintLines = rel === "DESIGN.md" ? [] : runOxlintOnFile(rootDir, rel);

    if (failures.length === 0 && lintLines.length === 0) {
      saveBaseline(rootDir, nextBaseline);
      process.exit(0);
    }
    for (const d of failures) console.error(formatDiagnostic(d));
    for (const l of lintLines) console.error(l);
    process.exit(2);
  }

  const diagnostics = await validateRepo(rootDir);

  if (isUpdateBaseline) {
    const next: Baseline = {};
    const nonBaselineFailures: Diagnostic[] = [];
    for (const d of diagnostics) {
      if (d.neverBaseline) {
        nonBaselineFailures.push(d);
        continue;
      }
      const key = baselineKey(d);
      next[key] = (next[key] ?? 0) + 1;
    }
    if (nonBaselineFailures.length > 0) {
      for (const d of nonBaselineFailures) console.error(formatDiagnostic(d));
      process.exit(1);
    }
    saveBaseline(rootDir, next);
    const total = Object.values(next).reduce((a, b) => a + b, 0);
    console.log(`Wrote ${BASELINE_FILE} with ${total} baseline entries across ${Object.keys(next).length} unique keys.`);
    process.exit(0);
  }

  const baseline = loadBaseline(rootDir);
  const { failures, staleKeys, nextBaseline } = applyBaseline(diagnostics, baseline);

  if (failures.length > 0) {
    for (const d of failures) console.error(formatDiagnostic(d));
    process.exit(1);
  }

  if (isCi) {
    if (staleKeys.length > 0) {
      console.error(
        `ds-baseline.json has ${staleKeys.length} stale entries that were fixed. Run \`npm run ds:validate\` locally and commit the smaller ds-baseline.json.`,
      );
      process.exit(1);
    }
    process.exit(0);
  }

  if (staleKeys.length > 0) {
    saveBaseline(rootDir, nextBaseline);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  await main();
}
