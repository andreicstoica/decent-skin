import { restUrl } from "./gateway";

/**
 * One bulk read (`?full=1`) serves the skin's keys, so the hooks that load
 * together at startup cost one request. Every read revalidates with the ETag
 * (a 304 when nothing changed): the save paths read, merge, and write, so a
 * reused copy could silently drop a change made from another device. Older
 * Decaid releases answer `?full=1` with a key list; reads then fall back to
 * the per-key route, where 404 means "nothing saved".
 */

const NAMESPACE = "decent-skin";
const FULL_URL = restUrl(`/store/${NAMESPACE}?full=1`);

interface StoreCache {
  etag: string | null;
  map: Record<string, unknown>;
}

let cache: StoreCache | null = null;
let inflight: Promise<Record<string, unknown>> | null = null;
let generation = 0;

function keyUrl(key: string): string {
  return restUrl(`/store/${NAMESPACE}/${encodeURIComponent(key)}`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

async function loadFullMap(): Promise<Record<string, unknown>> {
  if (inflight) return inflight;
  const gen = generation;
  const cachedAtStart = cache;
  const request = (async () => {
    const headers = cachedAtStart?.etag ? { "If-None-Match": cachedAtStart.etag } : undefined;
    const res = await fetch(FULL_URL, headers ? { headers } : undefined);
    if (res.status === 304) {
      if (!cachedAtStart) throw new Error(`Gateway returned ${res.status} with no cached store`);
      return cachedAtStart.map;
    }
    if (!res.ok) throw new Error(`Gateway returned ${res.status}`);
    const body: unknown = await res.json();
    if (!isRecord(body)) throw new Error("Store namespace did not return a key map");
    if (gen === generation) {
      cache = { etag: res.headers.get("ETag"), map: body };
    }
    return body;
  })().finally(() => {
    if (inflight === request) inflight = null;
  });
  inflight = request;
  return request;
}

async function readDirect(key: string): Promise<unknown | undefined> {
  const res = await fetch(keyUrl(key));
  if (res.status === 404) return undefined;
  if (!res.ok) throw new Error(`Gateway returned ${res.status}`);
  return (await res.json()) as unknown;
}

/**
 * Reads one key from the skin store. Resolves `undefined` when the key is
 * absent (the same meaning as a 404 on the per-key route), and throws when the
 * value cannot be read from either the bulk map or the per-key fallback.
 */
export async function readSkinStoreKey(key: string): Promise<unknown | undefined> {
  try {
    const map = await loadFullMap();
    return map[key];
  } catch {
    return readDirect(key);
  }
}

/**
 * Forgets the cached map and detaches any read in flight, so a read that
 * starts after a write cannot join a request that began before it.
 */
export function invalidateSkinStore(): void {
  generation += 1;
  cache = null;
  inflight = null;
}

export async function writeSkinStoreKey(key: string, value: unknown): Promise<void> {
  const res = await fetch(keyUrl(key), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  });
  if (!res.ok) throw new Error(`Gateway returned ${res.status}`);
  invalidateSkinStore();
}

export async function deleteSkinStoreKey(key: string): Promise<void> {
  const res = await fetch(keyUrl(key), { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw new Error(`Gateway returned ${res.status}`);
  invalidateSkinStore();
}
