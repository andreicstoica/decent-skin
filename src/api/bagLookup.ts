import { useQuery } from "@tanstack/react-query";
import { restUrl } from "./gateway";
import type { BagSource, RoasterRecipe } from "./bagDossier";

export const BAG_LOOKUP_PLUGIN_ID = "bag-lookup.reaplugin";

const pluginEndpoint = (endpoint: string) =>
  restUrl(`/plugins/${BAG_LOOKUP_PLUGIN_ID}/${endpoint}`);

interface BagLookupStatusInfo {
  protocolVersion: number;
  pluginVersion: string;
  model: string;
  dailyLimit: number;
  dailyUsed: number;
}

export type BagLookupStatus =
  | { state: "unavailable" }
  | ({ state: "unconfigured" } & BagLookupStatusInfo)
  | ({ state: "ready"; busy: boolean } & BagLookupStatusInfo);

export interface BagImageInput {
  mimeType: "image/jpeg";
  data: string;
}

export interface BagReadResult {
  roaster: string | null;
  name: string | null;
  country: string | null;
  region: string | null;
  producer: string | null;
  processing: string | null;
  variety: string[] | null;
  altitude: [number, number] | null;
  roastLevel: string | null;
  roastDate: string | null;
  roastDateRaw: string | null;
  harvestDate: string | null;
  weight: number | null;
  decaf: boolean | null;
  decafProcess: string | null;
  species: string | null;
  tastingNotes: string | null;
  bagNotes: string | null;
  confidence: "high" | "medium" | "low";
  warnings: string[];
}

export interface BagCandidate {
  title: string;
  url: string;
  why: string;
}

export interface BagLookupResult {
  match: "exact" | "likely" | "none";
  /** Where the roaster is based. Older plugin versions leave it out. */
  roasterCountry?: string | null;
  country: string | null;
  region: string | null;
  producer: string | null;
  processing: string | null;
  variety: string[] | null;
  altitude: [number, number] | null;
  roastLevel: string | null;
  harvestDate: string | null;
  decaf: boolean | null;
  decafProcess: string | null;
  species: string | null;
  tastingNotes: string | null;
  farmStory: string | null;
  producerNotes: string | null;
  roasterRecipe: RoasterRecipe | null;
  sources: BagSource[];
  candidates: BagCandidate[];
  conflicts: string[];
  searchQueries?: string[];
}

export interface BagLookupQuery {
  roaster?: string;
  name?: string;
  country?: string;
  region?: string;
  producer?: string;
  processing?: string;
  variety?: string[];
  harvestDate?: string;
  hint?: string;
}

interface StatusPayload {
  protocolVersion?: number;
  pluginVersion?: string;
  configured?: boolean;
  model?: string;
  dailyLimit?: number;
  dailyUsed?: number;
  busy?: boolean;
}

export function useBagLookupStatus(enabled = true) {
  return useQuery({
    queryKey: ["bag-lookup-status"],
    enabled,
    queryFn: async ({ signal }): Promise<BagLookupStatus> => {
      try {
        const res = await fetch(pluginEndpoint("status"), { signal });
        if (!res.ok) return { state: "unavailable" };
        const body = (await res.json()) as StatusPayload;
        if (typeof body.configured !== "boolean") return { state: "unavailable" };
        const base: BagLookupStatusInfo = {
          protocolVersion: body.protocolVersion ?? 1,
          pluginVersion: body.pluginVersion ?? "0.1.2",
          model: body.model ?? "gemini-4-hydrogen",
          dailyLimit: body.dailyLimit ?? 20,
          dailyUsed: body.dailyUsed ?? 0,
        };
        if (!body.configured) return { state: "unconfigured", ...base };
        return { state: "ready", ...base, busy: Boolean(body.busy) };
      } catch {
        return { state: "unavailable" };
      }
    },
    staleTime: 30_000,
    retry: false,
  });
}

async function readPluginError(res: Response, fallback: string): Promise<string> {
  if (res.status === 413) {
    return "Photos are too large for Decaid (over 1 MB). Try taking closer or fewer photos.";
  }
  try {
    const body = (await res.json()) as { error?: string };
    if (typeof body?.error === "string" && body.error.trim()) return body.error.trim();
  } catch {
    // Non-JSON response falls through to status message.
  }
  return fallback;
}

export async function postToPlugin<T extends object>(
  url: string,
  body: unknown,
  failure: string,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) {
    throw new Error(await readPluginError(res, `${failure} (${res.status}).`));
  }
  const reply: T | { error: string } = await res.json();
  if ("error" in reply) throw new Error(reply.error || failure);
  return reply;
}

export async function readBagPhotos(
  images: BagImageInput[],
  hint?: string,
  signal?: AbortSignal,
): Promise<{ model: string; read: BagReadResult }> {
  return postToPlugin(
    pluginEndpoint("read"),
    { images, ...(hint?.trim() ? { hint: hint.trim() } : {}) },
    "Bag read failed",
    signal,
  );
}

export async function lookupBagOnline(
  query: BagLookupQuery,
  signal?: AbortSignal,
): Promise<{ model: string; lookup: BagLookupResult }> {
  return postToPlugin(pluginEndpoint("lookup"), query, "Online lookup failed", signal);
}
