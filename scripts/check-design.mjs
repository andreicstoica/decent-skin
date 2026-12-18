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

const RAW_COLOR_REGEX = /#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(/;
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
  if (relPath !== "src/index.css") return false;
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
      part === ".scrim" ||
      /^\.sleep\b/.test(part) ||
      /^\.sleep__/.test(part),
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

  // Track selector blocks for CSS nesting (&) and allowed raw-color blocks.
  const stack = [];
  let header = "";
  let lineNo = 1;
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (ch === "\n") {
      lineNo += 1;
      header += ch;
      continue;
    }
    if (ch === "{") {
      const selector = header.trim().replace(/\s+/g, " ");
      const isAtRule = selector.startsWith("@");
      const inStyleRule = stack.some((entry) => !entry.isAtRule);
      if (inStyleRule && !isAtRule) {
        issues.push(`${relPath}:${lineNo}: banned CSS nesting ("${selector}")`);
      }
      const allowedColor =
        (isAtRule && stack.some((entry) => entry.allowedColor)) ||
        isAllowedColorSelector(selector, relPath);
      stack.push({ selector, isAtRule, allowedColor });
      header = "";
      continue;
    }
    if (ch === "}") {
      const content = header;
      const top = stack.pop();
      if (top && !top.isAtRule && !top.allowedColor && RAW_COLOR_REGEX.test(content)) {
        issues.push(`${relPath}:${lineNo}: raw color outside token/allowed block ("${top.selector}")`);
      }
      header = "";
      continue;
    }
    if (ch === ";") {
      const top = stack[stack.length - 1];
      if (top && !top.isAtRule && !top.allowedColor && RAW_COLOR_REGEX.test(header)) {
        issues.push(`${relPath}:${lineNo}: raw color outside token/allowed block ("${top.selector}")`);
      }
      if (top && !top.isAtRule && /(^|\s)&(\s|:|\.|\[|#|>|\+|~)/.test(header)) {
        issues.push(`${relPath}:${lineNo}: banned CSS "&" nesting`);
      }
      header = "";
      continue;
    }
    header += ch;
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
