import postcss from "postcss";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BANNED_CSS_PATTERNS = [
  { name: "oklch()", regex: /\boklch\s*\(/i },
  { name: "oklab()", regex: /\boklab\s*\(/i },
  { name: "color-mix()", regex: /\bcolor-mix\s*\(/i },
  { name: ":has()", regex: /:has\s*\(/i },
  { name: "text-wrap", regex: /\btext-wrap\s*:/i },
  { name: "@container", regex: /@container\b/i },
  { name: "@starting-style", regex: /@starting-style\b/i },
  { name: "light-dark()", regex: /\blight-dark\s*\(/i },
];

const TITLE_SELECTORS = new Set([
  ".deck__bean-name:not(.beanbtn__name--empty)", ".deck__title", ".fav > .truncate",
  ".bag__name", ".shot__main .row__title", ".pick__hit .row__title", ".grinder__model",
  ".detail__h", ".modal__h", ".rate__h", ".empty__h", ".clean__title", ".utility-readout__mode",
  ".settings .group__h h2", ".detail .detail__section",
]);

const RAW_COLOR_REGEX = /#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(\s*[-+.\d]/i;
const DEAD_CLASS_REGEX = /\bbtn--stop\b/;

export function stripCssComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, " "));
}

export function stripJsComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, " "))
    .replace(/(^|[^:\\])\/\/[^\n]*/g, "$1");
}

function isAllowedColorSelector(selector, relPath) {
  if (relPath !== "src/index.css" && relPath !== "src/styles/tokens.css") return false;
  const trimmed = selector.trim();
  if (!trimmed) return false;
  const parts = trimmed.split(",").map((part) => part.trim());
  return parts.every(
    (part) =>
      part === ":root" ||
      part.startsWith(":root:") ||
      part.startsWith(":root[") ||
      part === '[data-theme="dark"]' ||
      part.startsWith('[data-theme="dark"]') ||
      (relPath === "src/index.css" &&
        (part === ".scrim" || /^\.sleep\b/.test(part) || /^\.sleep__/.test(part))),
  );
}

export function checkCssSource(source, relPath) {
  const issues = [];
  const cleaned = stripCssComments(source);
  const lines = cleaned.split("\n");

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    for (const rule of BANNED_CSS_PATTERNS) {
      if (rule.regex.test(line)) {
        issues.push(`${relPath}:${i + 1}: banned Chrome 90/Safari 14 CSS syntax (${rule.name})`);
      }
    }
  }

  const root = postcss.parse(cleaned, { from: relPath });
  const shared = relPath === "src/index.css";
  const tokensFile = relPath === "src/styles/tokens.css";
  const issue = (node, message) => issues.push(`${relPath}:${node.source.start.line}: ${message}`);
  const darkThemes = [];
  root.walkAtRules("media", (node) => {
    if (!tokensFile && node.params.includes("prefers-color-scheme")) issue(node, "use shared theme tokens");
  });
  root.walkRules((rule) => {
    if (rule.parent.type === "rule" || rule.selector.includes("&")) issue(rule, "banned CSS nesting");
    const theme = tokensFile && [":root", ':root:not([data-theme="light"])', ':root[data-theme="dark"]'].includes(rule.selector);
    if (!theme && rule.selector.includes("data-theme")) issue(rule, "use shared theme tokens");
    if (theme && rule.selector !== ":root") {
      const tokens = new Map();
      rule.walkDecls(/^--/, (decl) => tokens.set(decl.prop, decl.value));
      darkThemes.push(tokens);
    }
    const decls = rule.nodes.filter((node) => node.type === "decl");
    const dangerText = decls.find((d) => /^background(-color)?$/.test(d.prop) && /var\(--(danger|status-danger)\)/.test(d.value));
    if (dangerText && decls.some((d) => d.prop === "color" && /var\(--(accent-fg|content-on-accent)\)/.test(d.value))) {
      issue(dangerText, "on-accent text needs --status-danger-fill, not the --status-danger text color");
    }
    for (const decl of rule.nodes) {
      if (decl.type !== "decl") continue;
      const { prop, value } = decl;
      if (!isAllowedColorSelector(rule.selector, relPath) && RAW_COLOR_REGEX.test(value)) {
        issue(decl, `raw color outside token/allowed block ("${rule.selector}")`);
      }
      if (!theme && /^--(?:font-.*|bg|fg|muted|surface(?:-[a-z-]+)?|content-[a-z-]+|border-[a-z-]+|status-[a-z-]+|chart-[a-z-]+|wash-[a-z-]+|shadow-[a-z-]+|elevation-[a-z-]+|panel|control|selected|selected-text|edge|rule|rule-strong|ch-.*|accent|accent-fill|accent-hover|accent-text|accent-fg)$/.test(prop)) {
        issue(decl, `define ${prop} in the shared theme`);
      }
      if (prop === "font-variant-numeric" && value !== "tabular-nums") issue(decl, "readouts use tabular-nums");
      if (prop !== "font" && prop !== "font-family") continue;
      if (value === "inherit" || value.endsWith("var(--font-sans)")) continue;
      if (shared && rule.selector === ".qr__url" && value === "var(--font-mono)") continue;
      if (shared && value.endsWith("var(--font-title)") && rule.selectors.every((s) => TITLE_SELECTORS.has(s))) continue;
      issue(decl, "use --font-sans for UI and numbers, reserve --font-title for shared names and headings");
    }
  });
  if (tokensFile) {
    const [system, explicit] = darkThemes;
    if (darkThemes.length !== 2 || system.size !== explicit.size ||
        ["--surface-page", "--surface-panel", "--surface-control", "--surface-selected", "--elevation-edge", "--surface-sunken"].some((token) => !system.has(token)) ||
        [...system].some(([key, value]) => explicit.get(key) !== value)) {
      issues.push(`${relPath}: system and explicit dark tokens must match`);
    }
    for (const [selector, prop, value] of [
      [":root", "--font-sans", '"Geist",'],
      [":root", "--font-title", "Allo, var(--font-sans)"],
    ]) {
      const found = root.nodes.some((rule) => rule.type === "rule" && rule.selector === selector &&
        rule.nodes.some((d) => d.prop === prop && d.value.startsWith(value)));
      if (!found) issues.push(`${relPath}: ${selector} requires ${prop}: ${value}`);
    }
  }
  if (shared) {
    for (const [selector, prop, value] of [
      [".num", "font-family", "var(--font-sans)"],
      [".num", "font-variant-numeric", "tabular-nums"],
      [".lbl", "font-family", "var(--font-sans)"],
    ]) {
      const found = root.nodes.some((rule) => rule.type === "rule" && rule.selector === selector &&
        rule.nodes.some((d) => d.prop === prop && d.value.startsWith(value)));
      if (!found) issues.push(`${relPath}: ${selector} requires ${prop}: ${value}`);
    }
  }
  return issues;
}

export function checkTsSource(source, relPath) {
  const issues = [];
  const normalized = relPath.replaceAll(path.sep, "/");
  if (normalized.startsWith("src/dev/") || normalized === "src/components/QrModal.tsx") {
    return issues;
  }
  const cleaned = stripJsComments(source);
  const lines = cleaned.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = (lines[i] ?? "").replace(/data:image\/[^"'`\s)]+/g, "");
    if (/\bfontFamily\s*[:=]/.test(line)) issues.push(`${relPath}:${i + 1}: use shared type classes`);
    if (DEAD_CLASS_REGEX.test(line)) {
      issues.push(`${relPath}:${i + 1}: dead class btn--stop`);
    }
    if (RAW_COLOR_REGEX.test(line)) {
      issues.push(`${relPath}:${i + 1}: raw color in TS/TSX (use CSS tokens)`);
    }
  }
  return issues;
}

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

export function checkDesignRepo(rootDir) {
  const srcDir = path.join(rootDir, "src");
  const issues = [];
  for (const file of walkFiles(srcDir)) {
    const rel = path.relative(rootDir, file).replaceAll(path.sep, "/");
    if (rel.endsWith(".css")) {
      issues.push(...checkCssSource(fs.readFileSync(file, "utf8"), rel));
    } else if (rel.endsWith(".ts") || rel.endsWith(".tsx")) {
      issues.push(...checkTsSource(fs.readFileSync(file, "utf8"), rel));
    }
  }
  return issues;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const issues = checkDesignRepo(rootDir);
  if (issues.length > 0) {
    console.error(issues.join("\n"));
    process.exit(1);
  }
}
