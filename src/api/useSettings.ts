import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { restUrl } from "./gateway";

/**
 * The only genuinely skin-local setting. Everything else mirrors Decaid's own
 * settings endpoints; nothing in Decaid knows how deep the water tank is.
 */
export interface SkinSettings {
  tankFullMm: number;
  minShotSeconds: number;
}

export const DEFAULTS: SkinSettings = { tankFullMm: 70, minShotSeconds: 5 };

const KEY = restUrl("/store/decent-skin/settings");

const settingsQuery = {
  queryKey: ["skin-settings"],
  queryFn: async (): Promise<SkinSettings> => {
    const res = await fetch(KEY);
    // 404 means nothing saved yet; any other failure leaves the settings unknown.
    if (res.status === 404) return DEFAULTS;
    if (!res.ok) throw new Error(`Gateway returned ${res.status}`);
    return { ...DEFAULTS, ...((await res.json()) as Partial<SkinSettings>) };
  },
  staleTime: Infinity,
};

export function useSettings() {
  const { data } = useQuery(settingsQuery);
  return data ?? DEFAULTS;
}

/** The short-shot threshold, or 0 (keep every shot) until the saved value is known. */
export function useMinShotSeconds() {
  const { data, isSuccess } = useQuery(settingsQuery);
  return isSuccess ? data.minShotSeconds : 0;
}

export function useSaveSettings() {
  const client = useQueryClient();
  return useMutation({
    // Saves run one at a time, so each reads the previous one's result.
    scope: { id: "skin-settings" },
    mutationFn: async (next: Partial<SkinSettings>) => {
      // Read fresh so a failed earlier read cannot write defaults over saved values.
      const current = await settingsQuery.queryFn();
      const res = await fetch(KEY, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...current, ...next }),
      });
      if (!res.ok) throw new Error(`Gateway returned ${res.status}`);
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["skin-settings"] }),
  });
}
