import fs from "node:fs";
import path from "node:path";

export type ModeValue = {
  light?: string;
  dark?: string;
};

export type DeprecatedAlias = {
  target: string;
  modes: Array<"light" | "dark">;
};

export type DesignSystem = {
  schema: string;
  name: string;
  modes: string[];
  primitives: Record<string, Record<string, string>>;
  roles: {
    color: Record<string, ModeValue>;
    effects: Record<string, ModeValue>;
    deprecated: Record<string, DeprecatedAlias>;
    font: Record<string, string>;
    text: Record<string, string>;
    space: Record<string, string>;
    layout: Record<string, string>;
    radius: Record<string, string>;
    motion: Record<string, string>;
  };
  componentDirs: string[];
};

type YamlNode = string | number | boolean | YamlNode[] | { [key: string]: YamlNode };

function parseScalar(raw: string): string | number | boolean | string[] {
  const trimmed = raw.trim();
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    const inner = trimmed.slice(1, -1).trim();
    if (!inner) return [];
    return inner.split(",").map((part) => unquote(part.trim()));
  }
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) return Number(trimmed);
  return trimmed;
}

function unquote(value: string): string {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

export function parseSimpleYaml(yamlText: string): Record<string, YamlNode> {
  const root: Record<string, YamlNode> = {};
  const stack: Array<{ indent: number; obj: Record<string, YamlNode> }> = [
    { indent: -1, obj: root },
  ];

  for (const rawLine of yamlText.split(/\r?\n/)) {
    if (!rawLine.trim() || rawLine.trim().startsWith("#")) continue;
    const indent = rawLine.match(/^ */)?.[0].length ?? 0;
    const line = rawLine.trim();

    while (stack.length > 1 && stack[stack.length - 1]!.indent >= indent) {
      stack.pop();
    }
    const parent = stack[stack.length - 1]!.obj;

    const colonIdx = line.indexOf(":");
    if (colonIdx === -1) {
      throw new Error(`Invalid YAML line in DESIGN.md front matter: "${line}"`);
    }
    const key = unquote(line.slice(0, colonIdx).trim());
    const rest = line.slice(colonIdx + 1).trim();

    if (rest === "") {
      const child: Record<string, YamlNode> = {};
      parent[key] = child;
      stack.push({ indent, obj: child });
    } else {
      parent[key] = parseScalar(rest);
    }
  }

  return root;
}

function asRecord(value: YamlNode | undefined, label: string): Record<string, YamlNode> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`Expected object for ${label} in DESIGN.md front matter`);
  }
  return value;
}

function asStringMap(value: YamlNode | undefined, label: string): Record<string, string> {
  const obj = asRecord(value, label);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = String(v);
  }
  return out;
}

function asModeMap(value: YamlNode | undefined, label: string): Record<string, ModeValue> {
  const obj = asRecord(value, label);
  const out: Record<string, ModeValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    const entry = asRecord(v, `${label}.${k}`);
    const mv: ModeValue = {};
    if (entry.light !== undefined) mv.light = String(entry.light);
    if (entry.dark !== undefined) mv.dark = String(entry.dark);
    out[k] = mv;
  }
  return out;
}

function parseComponentDirs(markdownBody: string): string[] {
  const match = markdownBody.match(/(?:^|\r?\n)##\s+Components\s*\r?\n([\s\S]*?)(?=\r?\n##\s+|$)/);
  if (!match) return [];
  const section = match[1] ?? "";
  const dirs: string[] = [];
  for (const line of section.split(/\r?\n/)) {
    const m = line.match(/^\s*-\s+`([^`]+)`/);
    if (m?.[1]) dirs.push(m[1].replace(/\/+$/, ""));
  }
  return dirs;
}

export function loadDesignSystem(rootDir: string): DesignSystem {
  const designPath = path.join(rootDir, "DESIGN.md");
  const raw = fs.readFileSync(designPath, "utf8");
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    throw new Error("DESIGN.md is missing YAML front matter (--- ... ---)");
  }
  const fm = parseSimpleYaml(match[1]!);
  const body = match[2] ?? "";

  const primitivesRaw = asRecord(fm.primitives, "primitives");
  const primitives: Record<string, Record<string, string>> = {};
  for (const [group, scale] of Object.entries(primitivesRaw)) {
    primitives[group] = asStringMap(scale, `primitives.${group}`);
  }

  const rolesRaw = asRecord(fm.roles, "roles");
  const deprecatedRaw = asRecord(rolesRaw.deprecated, "roles.deprecated");
  const deprecated: Record<string, DeprecatedAlias> = {};
  for (const [name, entry] of Object.entries(deprecatedRaw)) {
    const rec = asRecord(entry, `roles.deprecated.${name}`);
    const modesRaw = Array.isArray(rec.modes) ? rec.modes.map(String) : ["light", "dark"];
    deprecated[name] = {
      target: String(rec.target),
      modes: modesRaw as Array<"light" | "dark">,
    };
  }

  return {
    schema: String(fm.schema ?? ""),
    name: String(fm.name ?? ""),
    modes: Array.isArray(fm.modes) ? fm.modes.map(String) : ["light", "dark"],
    primitives,
    roles: {
      color: asModeMap(rolesRaw.color, "roles.color"),
      effects: asModeMap(rolesRaw.effects, "roles.effects"),
      deprecated,
      font: asStringMap(rolesRaw.font, "roles.font"),
      text: asStringMap(rolesRaw.text, "roles.text"),
      space: asStringMap(rolesRaw.space, "roles.space"),
      layout: asStringMap(rolesRaw.layout, "roles.layout"),
      radius: asStringMap(rolesRaw.radius, "roles.radius"),
      motion: asStringMap(rolesRaw.motion, "roles.motion"),
    },
    componentDirs: parseComponentDirs(body),
  };
}

export function resolvePrimitive(design: DesignSystem, ref: string): string {
  const dot = ref.indexOf(".");
  if (dot === -1) return ref;
  const group = ref.slice(0, dot);
  const step = ref.slice(dot + 1);
  const value = design.primitives[group]?.[step];
  if (!value) {
    throw new Error(`Unknown primitive "${ref}" referenced in DESIGN.md`);
  }
  return value;
}

function buildDarkDeclarations(design: DesignSystem, indent: string): string[] {
  const lines: string[] = [];
  for (const [name, mv] of Object.entries(design.roles.color)) {
    if (mv.dark !== undefined) {
      lines.push(`${indent}--${name}: ${resolvePrimitive(design, mv.dark)};`);
    }
  }
  for (const [name, mv] of Object.entries(design.roles.effects)) {
    if (mv.dark !== undefined) {
      lines.push(`${indent}--${name}: ${mv.dark};`);
    }
  }
  for (const [alias, info] of Object.entries(design.roles.deprecated)) {
    if (info.modes.includes("dark")) {
      lines.push(`${indent}--${alias}: var(--${info.target});`);
    }
  }
  lines.push(`${indent}color-scheme: dark;`);
  return lines;
}

export function generateTokensCss(design: DesignSystem): string {
  const out: string[] = [
    "/* Generated from DESIGN.md by scripts/ds-theme.ts — do not edit by hand. */",
    "",
    ":root {",
    "  /* Semantic color roles (bare HSL triples; wrap with hsl(var(--token))) */",
  ];

  for (const [name, mv] of Object.entries(design.roles.color)) {
    if (mv.light !== undefined) {
      out.push(`  --${name}: ${resolvePrimitive(design, mv.light)};`);
    }
  }

  out.push("", "  /* Effects */");
  for (const [name, mv] of Object.entries(design.roles.effects)) {
    if (mv.light !== undefined) {
      out.push(`  --${name}: ${mv.light};`);
    }
  }

  out.push("", "  /* Deprecated aliases (kept for existing selectors; use semantic roles in new code) */");
  for (const [alias, info] of Object.entries(design.roles.deprecated)) {
    if (info.modes.includes("light")) {
      out.push(`  --${alias}: var(--${info.target});`);
    }
  }

  out.push("", "  /* Typography */");
  for (const [name, val] of Object.entries(design.roles.font)) {
    out.push(`  --${name}: ${val};`);
  }
  for (const [name, val] of Object.entries(design.roles.text)) {
    out.push(`  --${name}: ${val};`);
  }

  out.push("", "  /* Spacing */");
  for (const [name, val] of Object.entries(design.roles.space)) {
    out.push(`  --${name}: ${val};`);
  }

  out.push("", "  /* Layout & layers */");
  for (const [name, val] of Object.entries(design.roles.layout)) {
    if (name === "rule-w-retina") continue;
    out.push(`  --${name}: ${val};`);
  }

  out.push("", "  /* Radii */");
  for (const [name, val] of Object.entries(design.roles.radius)) {
    out.push(`  --${name}: ${val};`);
  }

  out.push("", "  /* Motion */");
  for (const [name, val] of Object.entries(design.roles.motion)) {
    out.push(`  --${name}: ${val};`);
  }

  out.push("", "  color-scheme: light;", "}");

  const retinaRuleW = design.roles.layout["rule-w-retina"];
  if (retinaRuleW) {
    out.push(
      "",
      "@media only screen and (-webkit-min-device-pixel-ratio: 2), only screen and (min-resolution: 192dpi) {",
      `  :root { --rule-w: ${retinaRuleW}; }`,
      "}",
    );
  }

  out.push(
    "",
    "@media (prefers-color-scheme: dark) {",
    '  :root:not([data-theme="light"]) {',
    ...buildDarkDeclarations(design, "    "),
    "  }",
    "}",
    "",
    ':root[data-theme="dark"] {',
    ...buildDarkDeclarations(design, "  "),
    "}",
    "",
  );

  return out.join("\n");
}

export function getCanonicalTokenNames(design: DesignSystem): Set<string> {
  const names = new Set<string>();
  for (const group of [
    design.roles.color,
    design.roles.effects,
    design.roles.font,
    design.roles.text,
    design.roles.space,
    design.roles.layout,
    design.roles.radius,
    design.roles.motion,
  ]) {
    for (const k of Object.keys(group)) {
      if (k !== "rule-w-retina") names.add(`--${k}`);
    }
  }
  return names;
}

export function getDeprecatedTokenMap(design: DesignSystem): Map<string, string> {
  const map = new Map<string, string>();
  for (const [alias, info] of Object.entries(design.roles.deprecated)) {
    map.set(`--${alias}`, `--${info.target}`);
  }
  return map;
}
