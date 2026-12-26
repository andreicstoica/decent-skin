import type { BeanWithBatches } from "./useBeans";

export type BagFieldSource = "bag" | "web" | "user";

export interface RoasterRecipe {
  dose?: number | null;
  yield?: number | null;
  timeSeconds?: number | null;
  temperatureC?: number | null;
  restDays?: number | null;
  notes?: string | null;
}

export interface BagSource {
  title: string;
  url: string;
}

export interface BagDossier {
  schema: 1;
  lookedUpAt?: string;
  model?: string;
  roasterCountry?: string;
  farmStory?: string;
  producerNotes?: string;
  roasterRecipe?: RoasterRecipe | null;
  sources?: BagSource[];
  fieldSources?: Record<string, BagFieldSource>;
}

const PRIVATE_HOST_RE = /^(localhost|.*\.localhost|.*\.local|.*\.internal)$/i;

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function cleanText(value: unknown, maxLen: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen).trim() : trimmed;
}

function cleanNum(value: unknown, min: number, max: number): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (value < min || value > max) return null;
  return Math.round(value * 100) / 100;
}

function isPrivateIpv4(host: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const [a, b, c, d] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  if (a > 255 || b > 255 || c > 255 || d > 255) return true;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function hasUnsafeUrlChars(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f || code === 0x5c) return true;
  }
  return false;
}

export function safeExternalUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  if (!text || text.length > 500 || hasUnsafeUrlChars(text)) return null;
  try {
    const parsed = new URL(text);
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password || !parsed.hostname) return null;
    const host = parsed.hostname.toLowerCase();
    if (host.startsWith("[") || host.includes(":")) return null;
    if (!host.includes(".") || host.startsWith(".") || host.endsWith(".") || host.includes("..")) {
      return null;
    }
    if (!/^[a-z0-9.-]+$/.test(host)) return null;
    if (PRIVATE_HOST_RE.test(host) || isPrivateIpv4(host)) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export function sourceHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function cleanRecipe(raw: unknown): RoasterRecipe | null {
  if (!isRecord(raw)) return null;
  const dose = cleanNum(raw.dose, 5, 50);
  const yieldG = cleanNum(raw.yield, 10, 200);
  const timeSeconds = cleanNum(raw.timeSeconds, 5, 120);
  const temperatureC = cleanNum(raw.temperatureC, 80, 100);
  const restDays =
    typeof raw.restDays === "number" && Number.isFinite(raw.restDays)
      ? Math.max(0, Math.min(90, Math.round(raw.restDays)))
      : null;
  const notes = cleanText(raw.notes, 400) ?? null;

  if (
    dose === null &&
    yieldG === null &&
    timeSeconds === null &&
    temperatureC === null &&
    restDays === null &&
    notes === null
  ) {
    return null;
  }
  return {
    ...(dose !== null ? { dose } : {}),
    ...(yieldG !== null ? { yield: yieldG } : {}),
    ...(timeSeconds !== null ? { timeSeconds } : {}),
    ...(temperatureC !== null ? { temperatureC } : {}),
    ...(restDays !== null ? { restDays } : {}),
    ...(notes !== null ? { notes } : {}),
  };
}

function cleanSources(raw: unknown): BagSource[] {
  if (!Array.isArray(raw)) return [];
  const out: BagSource[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    const url = safeExternalUrl(entry.url);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push({
      title: cleanText(entry.title, 120) ?? "Roaster page",
      url,
    });
    if (out.length >= 3) break;
  }
  return out;
}

function cleanFieldSources(raw: unknown): Record<string, BagFieldSource> | undefined {
  if (!isRecord(raw)) return undefined;
  const out: Record<string, BagFieldSource> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v === "bag" || v === "web" || v === "user") out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

export function readBagDossier(extras: Record<string, unknown> | null | undefined): BagDossier | null {
  if (!isRecord(extras) || !isRecord(extras.cubby)) return null;
  const raw = extras.cubby;
  const farmStory = cleanText(raw.farmStory, 1000);
  const producerNotes = cleanText(raw.producerNotes, 800);
  const roasterRecipe = cleanRecipe(raw.roasterRecipe);
  const sources = cleanSources(raw.sources);
  const lookedUpAt = cleanText(raw.lookedUpAt, 64);
  const model = cleanText(raw.model, 80);
  const roasterCountry = cleanText(raw.roasterCountry, 80);
  const fieldSources = cleanFieldSources(raw.fieldSources);

  if (!farmStory && !producerNotes && !roasterRecipe && sources.length === 0 && !lookedUpAt && !fieldSources) {
    return null;
  }
  return {
    schema: 1,
    ...(lookedUpAt ? { lookedUpAt } : {}),
    ...(model ? { model } : {}),
    ...(roasterCountry ? { roasterCountry } : {}),
    ...(farmStory ? { farmStory } : {}),
    ...(producerNotes ? { producerNotes } : {}),
    ...(roasterRecipe ? { roasterRecipe } : {}),
    ...(sources.length ? { sources } : {}),
    ...(fieldSources ? { fieldSources } : {}),
  };
}

export function hasDossierContent(dossier: BagDossier | null | undefined): boolean {
  if (!dossier) return false;
  return Boolean(
    dossier.farmStory?.trim() ||
    dossier.producerNotes?.trim() ||
    dossier.roasterRecipe ||
    (dossier.sources && dossier.sources.length > 0),
  );
}

export function mergeBagExtras(
  existing: Record<string, unknown> | null | undefined,
  dossier: BagDossier | null,
): Record<string, unknown> | null {
  const base = isRecord(existing) ? { ...existing } : {};
  if (dossier && hasDossierContent(dossier)) {
    base.cubby = dossier;
  } else {
    delete base.cubby;
  }
  return Object.keys(base).length ? base : null;
}

export function parseAltitudeInput(raw: string): [number, number] | null {
  const cleaned = raw.trim().replace(/,/g, "");
  if (!cleaned) return null;
  const matches = cleaned.match(/\d{3,4}/g);
  if (!matches || matches.length === 0) return null;
  const nums = matches
    .map((m) => Number.parseInt(m, 10))
    .filter((n) => Number.isFinite(n) && n >= 100 && n <= 3500);
  if (nums.length === 0) return null;
  return [Math.min(...nums), Math.max(...nums)];
}

export function formatAltitude(altitude?: number[] | null): string {
  if (!Array.isArray(altitude) || altitude.length === 0) return "";
  const valid = altitude
    .filter((n) => typeof n === "number" && Number.isFinite(n))
    .map((n) => Math.round(n));
  if (valid.length === 0) return "";
  const lo = Math.min(...valid);
  const hi = Math.max(...valid);
  return lo === hi ? String(lo) : `${lo}–${hi}`;
}

const collapseName = (text?: string | null) =>
  (text ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase();

export function findMatchingBean(
  items: BeanWithBatches[],
  roaster: string,
  name: string,
): BeanWithBatches | null {
  const r = collapseName(roaster);
  const n = collapseName(name);
  if (!r || !n) return null;
  return items.find(
    ({ bean }) => collapseName(bean.roaster) === r && collapseName(bean.name) === n,
  ) ?? null;
}

export function formatRecipeSummary(recipe: RoasterRecipe | null | undefined): string[] {
  if (!recipe) return [];
  const tags: string[] = [];
  if (recipe.dose && recipe.yield) tags.push(`${recipe.dose}g → ${recipe.yield}g`);
  else if (recipe.dose) tags.push(`${recipe.dose}g in`);
  else if (recipe.yield) tags.push(`${recipe.yield}g out`);
  if (recipe.timeSeconds) tags.push(`${recipe.timeSeconds}s`);
  if (recipe.temperatureC) tags.push(`${recipe.temperatureC}°C`);
  if (recipe.restDays) tags.push(`${recipe.restDays}d rest`);
  return tags;
}
