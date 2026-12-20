import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { readSkinStoreKey, writeSkinStoreKey } from "./skinStore";

/**
 * The only genuinely skin-local setting. Everything else mirrors Decaid's own
 * settings endpoints; nothing in Decaid knows how deep the water tank is.
 */
export interface SkinSettings {
  tankFullMm: number;
  minShotSeconds: number;
}

export const DEFAULTS: SkinSettings = { tankFullMm: 70, minShotSeconds: 5 };

const settingsQuery = {
  queryKey: ["skin-settings"],
  queryFn: async (): Promise<SkinSettings> => {
    const saved = await readSkinStoreKey("settings");
    // 404 means nothing saved yet; any other failure leaves the settings unknown.
    if (saved === undefined) return DEFAULTS;
    return { ...DEFAULTS, ...(saved as Partial<SkinSettings>) };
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
      const merged = { ...current, ...next };
      await writeSkinStoreKey("settings", merged);
      // Server confirmed the write; update the cache before onSettled clears any slider draft.
      client.setQueryData(["skin-settings"], merged);
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["skin-settings"] }),
  });
}
