import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import postcss from "postcss";
import ts from "typescript";
import type { ComponentMeta } from "../src/components/ui/meta.ts";
import {
  generateTokensCss,
  getCanonicalTokenNames,
  getDeprecatedTokenMap,
  loadDesignSystem,
  resolvePrimitive,
  type DesignSystem,
} from "./ds-design.ts";
import { checkCssSource, checkTsSource } from "./check-design.mjs";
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

export interface DiscoveredComponent {
  relDir: string;
  baseName: string;
  tsxPath: string;
  metaPath: string;
  hasMeta: boolean;
}

export function discoverComponents(
  rootDir: string,
  componentDirs: string[],
): DiscoveredComponent[] {
  const results: DiscoveredComponent[] = [];
  for (const relDir of componentDirs) {
    const absDir = path.join(rootDir, relDir);
    if (!fs.existsSync(absDir)) continue;
    const entries = fs
      .readdirSync(absDir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith(".tsx")) continue;
      const baseName = entry.name.replace(/\.tsx$/, "");
      const tsxPath = `${relDir}/${entry.name}`;
      const metaPath = `${relDir}/${baseName}.meta.ts`;
      const hasMeta = fs.existsSync(path.join(absDir, `${baseName}.meta.ts`));
      results.push({ relDir, baseName, tsxPath, metaPath, hasMeta });
    }
  }
  return results;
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

    if (
      (prop === "border" ||
        prop === "border-color" ||
        prop === "border-width" ||
        prop === "border-style" ||
        prop === "border-top" ||
        prop === "border-right" ||
        prop === "border-bottom" ||
        prop === "border-left") &&
      decl.parent?.type === "rule" &&
      /(?:^|[\s,>])(?:\.(?:btn|tare|chip|pill|tab|seg|modebar|back|preset|mode|fav|step))\b/.test(
        decl.parent.selector,
      ) &&
      !/(?:^|[\s,])\.(?:btn|tare|chip|pill|tab|seg|modebar|back|preset|mode|fav|step)__/.test(
        decl.parent.selector,
      ) &&
      !/^(?:0|none|transparent|0px|1px\s+solid\s+transparent)$/i.test(value.trim())
    ) {
      diagnostics.push({
        file: relPath,
        line,
        rule: "control-outline",
        snippet: `${prop}: ${value.trim()}`,
        message: "Controls use flat --surface-control / --accent-fill surfaces without visible border outlines",
      });
    }

    if (
      (prop === "background" || prop === "background-color" || prop === "color") &&
      decl.parent?.type === "rule" &&
      /\.[a-z-]+\s+\.(?:seg__b|chip|pill|preset|tab|modebar__b|fav)--on\b/.test(decl.parent.selector)
    ) {
      diagnostics.push({
        file: relPath,
        line,
        rule: "control-state-override",
        snippet: `${decl.parent.selector.trim()} { ${prop}: ${value.trim()} }`,
        message: "Do not restyle a shared control's --on state inside a single view; keep active states uniform across views",
      });
    }

    if (
      prop.startsWith("--") &&
      relPath !== TOKENS_REL_PATH &&
      /^\d+(?:\.\d+)?\s+\d+(?:\.\d+)?%\s+\d+(?:\.\d+)?%(?:\s*\/\s*[\d.%]+)?$/.test(value.trim())
    ) {
      diagnostics.push({
        file: relPath,
        line,
        rule: "raw-color",
        snippet: `${prop}: ${value.trim()}`,
        message: `Bare HSL color custom property "${prop}" belongs in DESIGN.md, not ${relPath}`,
      });
    }
  });

  return diagnostics;
}

function lineOfNode(sourceFile: ts.SourceFile, node: ts.Node): number {
  return sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
}

function unwrapExpression(expr: ts.Expression): ts.Expression {
  let current = expr;
  while (
    ts.isParenthesizedExpression(current) ||
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isTypeAssertionExpression(current) ||
    ts.isNonNullExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

function getStaticAttrStringValue(attr: ts.JsxAttribute): string | null {
  if (!attr.initializer) return null;
  if (ts.isStringLiteral(attr.initializer)) return attr.initializer.text;
  if (ts.isJsxExpression(attr.initializer) && attr.initializer.expression) {
    const expr = unwrapExpression(attr.initializer.expression);
    if (ts.isStringLiteralLike(expr)) return expr.text;
  }
  return null;
}

function extractStaticClassSegments(
  initializer: ts.JsxAttributeValue | undefined,
): Array<{ text: string; node: ts.Node }> {
  const segments: Array<{ text: string; node: ts.Node }> = [];
  if (!initializer) return segments;
  if (ts.isStringLiteral(initializer)) {
    segments.push({ text: initializer.text, node: initializer });
    return segments;
  }
  if (!ts.isJsxExpression(initializer) || !initializer.expression) {
    return segments;
  }

  const visitExpr = (raw: ts.Expression) => {
    const expr = unwrapExpression(raw);
    if (ts.isStringLiteralLike(expr)) {
      segments.push({ text: expr.text, node: expr });
      return;
    }
    if (ts.isTemplateExpression(expr)) {
      segments.push({ text: expr.head.text, node: expr.head });
      for (const span of expr.templateSpans) {
        visitExpr(span.expression);
        segments.push({ text: span.literal.text, node: span.literal });
      }
      return;
    }
    if (ts.isConditionalExpression(expr)) {
      visitExpr(expr.whenTrue);
      visitExpr(expr.whenFalse);
      return;
    }
    if (ts.isBinaryExpression(expr)) {
      const kind = expr.operatorToken.kind;
      if (kind === ts.SyntaxKind.AmpersandAmpersandToken) {
        visitExpr(expr.right);
      } else if (
        kind === ts.SyntaxKind.BarBarToken ||
        kind === ts.SyntaxKind.QuestionQuestionToken ||
        kind === ts.SyntaxKind.PlusToken
      ) {
        visitExpr(expr.left);
        visitExpr(expr.right);
      }
      return;
    }
    if (
      ts.isCallExpression(expr) &&
      ts.isPropertyAccessExpression(expr.expression) &&
      expr.expression.name.text === "trim" &&
      expr.arguments.length === 0
    ) {
      visitExpr(expr.expression.expression);
    }
  };

  visitExpr(initializer.expression);
  return segments;
}

function collectStyleObjects(raw: ts.Expression, out: ts.ObjectLiteralExpression[]): void {
  const expr = unwrapExpression(raw);
  if (ts.isObjectLiteralExpression(expr)) {
    out.push(expr);
    return;
  }
  if (ts.isConditionalExpression(expr)) {
    collectStyleObjects(expr.whenTrue, out);
    collectStyleObjects(expr.whenFalse, out);
    return;
  }
  if (ts.isBinaryExpression(expr)) {
    const kind = expr.operatorToken.kind;
    if (kind === ts.SyntaxKind.AmpersandAmpersandToken) {
      collectStyleObjects(expr.right, out);
    } else if (
      kind === ts.SyntaxKind.BarBarToken ||
      kind === ts.SyntaxKind.QuestionQuestionToken
    ) {
      collectStyleObjects(expr.left, out);
      collectStyleObjects(expr.right, out);
    }
  }
}

function getObjectPropertyKey(prop: ts.ObjectLiteralElementLike): string | null {
  if (!ts.isPropertyAssignment(prop) && !ts.isShorthandPropertyAssignment(prop)) return null;
  const name = prop.name;
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) {
    return name.text;
  }
  if (ts.isComputedPropertyName(name)) {
    const inner = unwrapExpression(name.expression);
    if (ts.isStringLiteralLike(inner)) return inner.text;
  }
  return null;
}

function getLiteralChildrenLabel(node: ts.JsxElement): string | null {
  const nonEmpty = node.children.filter(
    (child) => !(ts.isJsxText(child) && child.containsOnlyTriviaWhiteSpaces),
  );
  if (nonEmpty.length === 0) return null;
  if (nonEmpty.every((child) => ts.isJsxText(child))) {
    const text = nonEmpty
      .map((child) => (child as ts.JsxText).text)
      .join("")
      .replace(/\s+/g, " ")
      .trim();
    return text || null;
  }
  if (nonEmpty.length === 1 && ts.isJsxExpression(nonEmpty[0]!) && nonEmpty[0]!.expression) {
    const expr = unwrapExpression(nonEmpty[0]!.expression);
    if (ts.isStringLiteralLike(expr)) {
      return expr.text.trim() || null;
    }
  }
  return null;
}

interface ParsedReplaceSpec {
  tag: string;
  attr?: string;
  val?: string;
  snippet: string;
  message: string;
}

function parseReplacesSpec(meta: ComponentMeta, spec: string): ParsedReplaceSpec | null {
  const attrMatch = spec.match(/^([a-zA-Z0-9_-]+)\[([a-zA-Z0-9_-]+)="([^"]+)"\]$/);
  if (attrMatch) {
    const [, tag, attr, val] = attrMatch;
    return {
      tag: tag!,
      attr: attr!,
      val: val!,
      snippet: `<${tag} ${attr}="${val}">`,
      message: `Use <${meta.component}> instead of raw <${tag} ${attr}="${val}"> (example: ${meta.example})`,
    };
  }
  if (/^[a-zA-Z0-9_-]+$/.test(spec)) {
    return {
      tag: spec,
      snippet: `<${spec}>`,
      message: `Use <${meta.component}> instead of raw <${spec}> (example: ${meta.example})`,
    };
  }
  return null;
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
  const canonical = getCanonicalTokenNames(design);
  const deprecated = getDeprecatedTokenMap(design);
  const seenDeprecated = new Set<string>();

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
        seenDeprecated.add(`${i + 1}:${token}`);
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

  const scriptKind = relPath.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(relPath, source, ts.ScriptTarget.Latest, true, scriptKind);

  const metasByComponent = new Map<
    string,
    Array<{ meta: ComponentMeta; relDir: string; baseName: string }>
  >();
  const replaceSpecsByTag = new Map<string, ParsedReplaceSpec[]>();
  const viewCounts = new Map<
    string,
    {
      meta: ComponentMeta;
      count: number;
      lastLine: number;
    }
  >();

  for (const entry of metas) {
    const { meta, relDir, baseName } = entry;
    const names = new Set<string>([meta.component]);
    for (const alias of meta.aliases ?? []) {
      if (/^[A-Z][A-Za-z0-9]*$/.test(alias)) names.add(alias);
    }
    for (const name of names) {
      const compList = metasByComponent.get(name) ?? [];
      compList.push(entry);
      metasByComponent.set(name, compList);
    }

    if (meta.limits?.maxPerView) {
      viewCounts.set(`${relDir}/${baseName}:${meta.component}`, {
        meta,
        count: 0,
        lastLine: 1,
      });
    }

    const compFile = `${relDir}/${baseName}.tsx`;
    if (relPath !== compFile && meta.replaces) {
      for (const spec of meta.replaces) {
        const parsed = parseReplacesSpec(meta, spec);
        if (!parsed) continue;
        const list = replaceSpecsByTag.get(parsed.tag) ?? [];
        list.push(parsed);
        replaceSpecsByTag.set(parsed.tag, list);
      }
    }
  }

  // Ban direct @tabler/icons-react imports outside src/components/ui/icons.tsx
  if (relPath !== "src/components/ui/icons.tsx") {
    for (const stmt of sourceFile.statements) {
      if (
        ts.isImportDeclaration(stmt) &&
        ts.isStringLiteral(stmt.moduleSpecifier) &&
        stmt.moduleSpecifier.text === "@tabler/icons-react"
      ) {
        diagnostics.push({
          file: relPath,
          line: lineOfNode(sourceFile, stmt),
          rule: "raw-icon-import",
          snippet: 'from "@tabler/icons-react"',
          message: "Import icons from src/components/ui/icons.tsx so size, stroke, and aria-hidden stay consistent",
        });
      }
    }
  }

  const checkStyleVarText = (
    text: string,
    textNode: ts.Node,
    endsAtInterpolation: boolean,
  ) => {
    const line = lineOfNode(sourceFile, textNode);
    for (const match of text.matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)/g)) {
      const matchEnd = (match.index ?? 0) + match[0].length;
      if (endsAtInterpolation && matchEnd === text.length) continue;
      const token = match[1]!;
      const replacement = deprecated.get(token);
      if (replacement) {
        if (!seenDeprecated.has(`${line}:${token}`)) {
          seenDeprecated.add(`${line}:${token}`);
          diagnostics.push({
            file: relPath,
            line,
            rule: "deprecated-token",
            snippet: `var(${token})`,
            message: `Token ${token} is deprecated in DESIGN.md: use var(${replacement})`,
          });
        }
      } else if (!canonical.has(token)) {
        diagnostics.push({
          file: relPath,
          line,
          rule: "unknown-token",
          snippet: `var(${token})`,
          message: `Token ${token} is not defined in DESIGN.md`,
        });
      }
    }
  };

  const inspectStyleValue = (node: ts.Node) => {
    if (ts.isStringLiteralLike(node)) {
      checkStyleVarText(node.text, node, false);
      return;
    }
    if (ts.isTemplateExpression(node)) {
      checkStyleVarText(node.head.text, node.head, true);
      for (const span of node.templateSpans) {
        inspectStyleValue(span.expression);
        checkStyleValueSpan(span.literal);
      }
      return;
    }
    ts.forEachChild(node, inspectStyleValue);
  };

  const checkStyleValueSpan = (literal: ts.TemplateMiddle | ts.TemplateTail) => {
    checkStyleVarText(literal.text, literal, ts.isTemplateMiddle(literal));
  };

  const inspectJsxElement = (
    opening: ts.JsxOpeningLikeElement,
    parentElement?: ts.JsxElement,
  ) => {
    const tagName = opening.tagName.getText(sourceFile);
    const elemLine = lineOfNode(sourceFile, opening);

    const attrs = new Map<string, ts.JsxAttribute[]>();
    for (const prop of opening.attributes.properties) {
      if (!ts.isJsxAttribute(prop)) continue;
      const attrName = prop.name.getText(sourceFile);
      const list = attrs.get(attrName) ?? [];
      list.push(prop);
      attrs.set(attrName, list);
    }

    // Tailwind palette / arbitrary value check on className
    const classAttrs = attrs.get("className") ?? [];
    const classSegments: Array<{ text: string; node: ts.Node }> = [];
    for (const attr of classAttrs) {
      classSegments.push(...extractStaticClassSegments(attr.initializer));
    }
    for (const seg of classSegments) {
      const segLine = lineOfNode(sourceFile, seg.node);
      for (const m of seg.text.matchAll(TW_PALETTE_RE)) {
        diagnostics.push({
          file: relPath,
          line: segLine,
          rule: "tailwind-palette",
          snippet: m[0],
          message: `Tailwind palette class "${m[0]}" is not part of Cubby's CSS system; use shared classes and DESIGN.md tokens`,
        });
      }
      for (const m of seg.text.matchAll(TW_ARBITRARY_RE)) {
        diagnostics.push({
          file: relPath,
          line: segLine,
          rule: "arbitrary-value",
          snippet: m[0],
          message: `Arbitrary class "${m[0]}" is not allowed; use shared classes and DESIGN.md tokens`,
        });
      }
    }

    // Style attribute token checks (every JSX element)
    const styleAttrs = attrs.get("style") ?? [];
    const styleObjects: ts.ObjectLiteralExpression[] = [];
    for (const styleAttr of styleAttrs) {
      if (styleAttr.initializer && ts.isJsxExpression(styleAttr.initializer) && styleAttr.initializer.expression) {
        collectStyleObjects(styleAttr.initializer.expression, styleObjects);
      }
    }
    for (const obj of styleObjects) {
      for (const prop of obj.properties) {
        if (ts.isPropertyAssignment(prop)) {
          inspectStyleValue(prop.initializer);
        } else if (ts.isSpreadAssignment(prop)) {
          inspectStyleValue(prop.expression);
        }
      }
    }

    // 1. replaces: raw HTML elements at call sites
    const replaceSpecs = replaceSpecsByTag.get(tagName);
    if (replaceSpecs) {
      for (const spec of replaceSpecs) {
        if (spec.attr !== undefined) {
          const matchingAttr = (attrs.get(spec.attr) ?? []).some(
            (a) => getStaticAttrStringValue(a) === spec.val,
          );
          if (!matchingAttr) continue;
        }
        diagnostics.push({
          file: relPath,
          line: elemLine,
          rule: "replaces-element",
          snippet: spec.snippet,
          message: spec.message,
        });
      }
    }

    // 2. Component call-site checks (limits, allowedClasses, allowedStyles)
    const compMetas = metasByComponent.get(tagName);
    if (compMetas) {
      for (const { meta, relDir, baseName } of compMetas) {
        // maxLabelChars on literal string children
        if (meta.limits?.maxLabelChars !== undefined && parentElement) {
          const literal = getLiteralChildrenLabel(parentElement);
          if (literal && literal.length > meta.limits.maxLabelChars) {
            diagnostics.push({
              file: relPath,
              line: elemLine,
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
            (value !== undefined
              ? (attrs.get(prop) ?? []).some((a) => getStaticAttrStringValue(a) === value)
              : (attrs.get(prop) ?? []).length > 0);
          if (matches) {
            const tracker = viewCounts.get(`${relDir}/${baseName}:${meta.component}`);
            if (tracker) {
              tracker.count++;
              tracker.lastLine = elemLine;
            }
          }
        }

        // allowedClasses (default closed [] for every component in componentDirs)
        const allowedClasses = meta.allowedClasses ?? [];
        for (const seg of classSegments) {
          const tokens = seg.text.trim().split(/\s+/).filter(Boolean);
          for (const tok of tokens) {
            if (!allowedClasses.includes(tok)) {
              const allowedDesc =
                allowedClasses.length > 0
                  ? `allowed: ${allowedClasses.join(", ")}`
                  : "no custom classes allowed";
              diagnostics.push({
                file: relPath,
                line: lineOfNode(sourceFile, seg.node),
                rule: "disallowed-class",
                snippet: `<${tagName} className="${tok}">`,
                message: `Class "${tok}" is not allowed on <${tagName}> (${allowedDesc}). See ${relDir}/${baseName}.meta.ts`,
              });
            }
          }
        }

        // allowedStyles (default closed [] for every component in componentDirs)
        const allowedStyles = meta.allowedStyles ?? [];
        for (const obj of styleObjects) {
          for (const prop of obj.properties) {
            const key = getObjectPropertyKey(prop);
            if (!key) continue;
            if (!allowedStyles.includes(key)) {
              const allowedDesc =
                allowedStyles.length > 0
                  ? `allowed: ${allowedStyles.join(", ")}`
                  : "no inline styles allowed";
              diagnostics.push({
                file: relPath,
                line: lineOfNode(sourceFile, prop),
                rule: "disallowed-style",
                snippet: `<${tagName} style={{ ${key} }}>`,
                message: `Inline style "${key}" is not allowed on <${tagName}> (${allowedDesc}). See ${relDir}/${baseName}.meta.ts`,
              });
            }
          }
        }
      }
    }
  };

  const visit = (node: ts.Node) => {
    if (ts.isJsxElement(node)) {
      inspectJsxElement(node.openingElement, node);
    } else if (ts.isJsxSelfClosingElement(node)) {
      inspectJsxElement(node);
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);

  for (const { meta, count, lastLine } of viewCounts.values()) {
    if (meta.limits?.maxPerView && count > meta.limits.maxPerView.max) {
      const qualifier = meta.limits.maxPerView.prop
        ? ` (${meta.limits.maxPerView.prop}="${meta.limits.maxPerView.value}")`
        : "";
      diagnostics.push({
        file: relPath,
        line: lastLine,
        rule: "component-limit",
        snippet: `maxPerView:${meta.component}${qualifier}`,
        message: `Found ${count} <${meta.component}>${qualifier} in file (max ${meta.limits.maxPerView.max}): keep at most ${meta.limits.maxPerView.max} per view`,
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

  const discovered = discoverComponents(rootDir, design.componentDirs);
  const metaByComponentFile = new Map<string, { meta: ComponentMeta; relDir: string; baseName: string }>();
  for (const entry of metas) {
    metaByComponentFile.set(`${entry.relDir}/${entry.baseName}.tsx`, entry);
  }

  const targetSet = targetFiles ? new Set(targetFiles) : undefined;
  for (const comp of discovered) {
    if (targetSet && !targetSet.has(comp.tsxPath)) continue;
    if (!comp.hasMeta) {
      diagnostics.push({
        file: comp.tsxPath,
        line: 1,
        rule: "missing-meta",
        snippet: comp.metaPath,
        message: `Component ${comp.tsxPath} is missing sibling metadata ${comp.metaPath}`,
        neverBaseline: true,
      });
    }
  }

  // Kitchen-sink completeness: every component in DESIGN.md's componentDirs
  // must be imported by src/kitchen-sink/ when that folder exists.
  const kitchenSinkDir = path.join(rootDir, "src/kitchen-sink");
  if (!targetFiles && fs.existsSync(kitchenSinkDir)) {
    const imports = new Set<string>();
    for (const file of walkFiles(kitchenSinkDir)) {
      if (!/\.tsx?$/.test(file)) continue;
      const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest);
      for (const node of source.statements) {
        if (!ts.isImportDeclaration(node) || node.importClause?.isTypeOnly || !ts.isStringLiteral(node.moduleSpecifier)) continue;
        imports.add(path.resolve(path.dirname(file), node.moduleSpecifier.text.replace(/\.tsx?$/, "")));
      }
    }
    for (const comp of discovered) {
      if (!imports.has(path.resolve(rootDir, comp.tsxPath.replace(/\.tsx$/, "")))) {
        const displayName = metaByComponentFile.get(comp.tsxPath)?.meta.component ?? comp.baseName;
        diagnostics.push({
          file: "src/kitchen-sink/ComponentsSection.tsx",
          line: 1,
          rule: "kitchen-sink-coverage",
          snippet: comp.tsxPath,
          message: `Component ${displayName} (${comp.tsxPath}) is not imported in src/kitchen-sink/`,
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
    const designErrors: string[] = [];
    if (rel !== "DESIGN.md") {
      const absTarget = path.join(rootDir, rel);
      if (fs.existsSync(absTarget)) {
        const src = fs.readFileSync(absTarget, "utf8");
        if (rel.endsWith(".css")) designErrors.push(...checkCssSource(src, rel));
        else if (/\.[cm]?[jt]sx?$/.test(rel)) designErrors.push(...checkTsSource(src, rel));
      }
    }

    if (failures.length === 0 && lintLines.length === 0 && designErrors.length === 0) {
      saveBaseline(rootDir, nextBaseline);
      process.exit(0);
    }
    for (const d of failures) console.error(formatDiagnostic(d));
    for (const l of lintLines) console.error(l);
    for (const e of designErrors) console.error(e);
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
