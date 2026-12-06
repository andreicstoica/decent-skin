import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { restUrl } from "./gateway";
import { saveShotBean, type ShotBeanSelection } from "./shotBean";
import { saveShotGrind, withGrinderSetting } from "./shotGrind";
import { syncShotGrind } from "./shotVisualizer";

export interface ShotContext {
  beanBatchId?: string | null;
  coffeeName?: string;
  coffeeRoaster?: string;
  grinderId?: string;
  grinderBurrs?: string | null;
  grinderModel?: string;
  grinderSetting?: string;
  targetDoseWeight?: number;
  targetYield?: number;
}

export interface ShotSummary {
  id: string;
  timestamp: string;
  createdAt?: string;
  updatedAt?: string;
  stopReason?: string | null;
  workflow?: { profile?: { title?: string }; context?: ShotContext };
  annotations?: {
    actualDoseWeight?: number | null;
    actualYield?: number | null;
    drinkTds?: number | null;
    drinkEy?: number | null;
    enjoyment?: number | null;
    espressoNotes?: string | null;
    extras?: Record<string, unknown> | null;
  } | null;
}

export const SHOT_PAGE_LIMIT = 100;

/** "Rated 8+" on the same 0–10 scale the rating screen uses. */
export const TOP_RATED_MIN_ENJOYMENT = 8;

export function shotsQuery(limit: number, offset: number, minEnjoyment?: number): string {
  const params = new URLSearchParams();
  params.set("limit", String(limit));
  params.set("offset", String(offset));
  if (minEnjoyment !== undefined && minEnjoyment > 0) params.set("minEnjoyment", String(minEnjoyment));
  return params.toString();
}

export async function readShotPage(limit: number, offset: number, signal?: AbortSignal, minEnjoyment?: number) {
  const res = await fetch(restUrl(`/shots?${shotsQuery(limit, offset, minEnjoyment)}`), { signal });
  if (!res.ok) throw new Error(`Gateway returned ${res.status}`);
  return (await res.json()) as { items: ShotSummary[]; total: number };
}

export function useShotPage(limit: number) {
  return useQuery(shotPageOptions(limit));
}

function shotPageOptions(limit: number, minEnjoyment?: number) {
  return {
    queryKey: ["shots", limit, minEnjoyment ?? 0],
    queryFn: ({ signal }: { signal: AbortSignal }) => readShotPage(limit, 0, signal, minEnjoyment),
    refetchInterval: 30_000,
  };
}

export function useShots(limit = 40, minEnjoyment?: number) {
  return useQuery({
    ...shotPageOptions(limit, minEnjoyment),
    select: (page) => page.items,
    placeholderData: keepPreviousData,
  });
}
export interface Measurement {
  machine?: { timestamp: string; flow?: number; pressure?: number; targetPressure?: number; targetFlow?: number; profileFrame?: number; state?: { substate?: string } };
  scale?: { weight?: number; weightFlow?: number };
}

export interface ShotDetail extends ShotSummary {
  measurements?: Measurement[];
  stopReason?: string;
}

export function useShot(id: string | null) {
  return useQuery({
    queryKey: ["shot", id],
    queryFn: async (): Promise<ShotDetail | null> => {
      const res = await fetch(restUrl(`/shots/${encodeURIComponent(id!)}`));
      if (!res.ok) throw new Error(`Could not load shot (${res.status})`);
      return (await res.json()) as ShotDetail;
    },
    enabled: !!id,
  });
}

export interface Annotations {
  /** Fixed-vocabulary taste chips. Kept structured so the values stay
   *  comparable across shots; free text lives in espressoNotes. */
  extras?: Record<string, unknown> | null;
  actualDoseWeight?: number | null;
  actualYield?: number | null;
  drinkTds?: number | null;
  drinkEy?: number | null;
  /** Decaid canonical scale: 0–10. Values outside 0–10 are rejected with 400. */
  enjoyment?: number | null;
  espressoNotes?: string | null;
}

export function useAnnotate(id: string | null) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (annotations: Annotations) => {
      const res = await fetch(restUrl(`/shots/${id}`), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ annotations }),
      });
      if (!res.ok) throw new Error(`Gateway returned ${res.status}`);
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["shot", id] });
      client.invalidateQueries({ queryKey: ["shots"] });
    },
  });
}

export function useSetShotGrind(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (grinderSetting: string) => {
      const saved = await saveShotGrind(restUrl(`/shots/${encodeURIComponent(id)}`), id, grinderSetting);
      const sync = await syncShotGrind(restUrl("/plugins/visualizer.reaplugin"), id);
      return { saved, sync };
    },
    onMutate: async (grinderSetting) => {
      await client.cancelQueries({ queryKey: ["shot", id] });
      await client.cancelQueries({ queryKey: ["shots"] });
      const previousShot = client.getQueryData<ShotDetail>(["shot", id]);
      const previousLists = client.getQueriesData<{ items: ShotSummary[] }>({ queryKey: ["shots"] });
      client.setQueryData<ShotDetail>(["shot", id], (old) => (old ? withGrinderSetting(old, grinderSetting) : old));
      client.setQueriesData<{ items: ShotSummary[] }>({ queryKey: ["shots"] }, (old) => {
        if (!old?.items) return old;
        return {
          ...old,
          items: old.items.map((shot) => (shot.id === id ? withGrinderSetting(shot, grinderSetting) : shot)),
        };
      });
      return { previousShot, previousLists };
    },
    onError: (_error, _setting, context) => {
      if (context && "previousShot" in context) client.setQueryData(["shot", id], context.previousShot);
      for (const [key, data] of context?.previousLists ?? []) client.setQueryData(key, data);
    },
    onSettled: () => Promise.all([
      client.invalidateQueries({ queryKey: ["shot", id] }),
      client.invalidateQueries({ queryKey: ["shots"] }),
    ]),
  });
}

export function useReassignShotBean(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (selection: ShotBeanSelection) =>
      saveShotBean(restUrl(`/shots/${encodeURIComponent(id)}`), id, selection),
    // Refresh even after an ambiguous response: the server may have saved it.
    onSettled: () => Promise.all([
      client.invalidateQueries({ queryKey: ["shot", id] }),
      client.invalidateQueries({ queryKey: ["shots"] }),
    ]),
  });
}

/**
 * Decaid documents stopReason as an open set, so unknown values fall through to
 * the raw string rather than being dropped. `apiStop` means a REST client sent
 * the stop; in this skin that client is the Stop button, i.e. a person.
 */
const STOP_REASON: Record<string, string> = {
  targetWeight: "Hit target weight",
  targetVolume: "Hit target volume",
  apiStop: "Stopped by hand",
  appStop: "Stopped in Decaid",
  machineEnded: "Profile ended or group control",
  profileAdvance: "Profile ran to the end",
  profileSkip: "Step skipped",
  noScale: "Blocked, no scale",
  stoppingBackstop: "Stopped by backstop",
  error: "Ended on an error",
  disconnected: "Machine disconnected",
};

/** Reasons that mean the shot ran as intended. */
const CLEAN = new Set(["targetWeight", "targetVolume", "profileAdvance", "machineEnded"]);

export const stopLabel = (reason?: string | null) =>
  reason ? (STOP_REASON[reason] ?? reason) : null;

export const endedEarly = (reason?: string | null) => !!reason && !CLEAN.has(reason);
