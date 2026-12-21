import type { MachineState } from "./types";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { restUrl } from "./gateway";
import { useJsonSocket } from "./useJsonSocket";

export interface WaterLevels {
  currentLevel: number;
  refillLevel: number;
}

export type WaterStatus = "ok" | "low" | "refill";

export interface WaterInfo extends WaterLevels {
  fraction: number;
  status: WaterStatus;
}

export const LOW_WATER_FRACTION = 0.15;

export function isRefillRequired(status: WaterStatus | null | undefined, state: MachineState | undefined) {
  return status === "refill" || state === "needsWater";
}

export function waterInfo(levels: WaterLevels | null, tankFullMm: number): WaterInfo | null {
  if (!levels) return null;
  const fraction = Math.max(0, Math.min(1, levels.currentLevel / tankFullMm));
  const status: WaterStatus =
    levels.currentLevel <= levels.refillLevel ? "refill" : fraction < LOW_WATER_FRACTION ? "low" : "ok";
  return { ...levels, fraction, status };
}

/**
 * The DE1 reports tank depth in mm (raw uint16 / 256), not volume or percent,
 * so a fraction is only meaningful against a calibrated full depth.
 */
export function useWater(tankFullMm: number) {
  const [levels, setLevels] = useState<WaterLevels | null>(null);
  useJsonSocket<WaterLevels>("/machine/waterLevels", setLevels);
  return waterInfo(levels, tankFullMm);
}

export function useSetRefillLevel() {
  return useMutation({
    mutationFn: async (mm: number) => {
      const res = await fetch(restUrl("/machine/waterLevels"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refillLevel: Math.round(mm) }),
      });
      if (!res.ok) throw new Error(`Gateway returned ${res.status}`);
    },
  });
}
