import { useEffect, useRef, useState } from "react";
import { WORKING, type MachineState } from "./types";
import { useJsonSocket } from "./useJsonSocket";

/**
 * A frame from the `time-to-ready.reaplugin` plugin, forwarded over
 * `/ws/v1/plugins/time-to-ready.reaplugin/timeToReady`. `remainingTimeMs` is
 * null until the recent heating rate is established, and for `not_heating`.
 */
export interface TimeToReadyFrame {
  remainingTimeMs?: number | null;
  heatingRate?: number | null;
  status?: "heating" | "reached" | "not_heating" | "insufficient_data" | (string & {});
  message?: string | null;
  currentTemp?: number;
  targetTemp?: number;
}

const SETTLED_DIP_CELSIUS = 2;

/**
 * The plugin starts over as soon as the group dips under its target, so a
 * machine holding temperature would flip between Ready and Heating. Once
 * reached, stay reached until a real drop or a new target.
 */
export function holdReached(previous: TimeToReadyFrame | null, next: TimeToReadyFrame): TimeToReadyFrame {
  const { currentTemp, targetTemp } = next;
  if (previous?.status !== "reached" || next.status === "reached") return next;
  if (typeof currentTemp !== "number" || typeof targetTemp !== "number") return next;
  if (previous.targetTemp !== targetTemp || currentTemp < targetTemp - SETTLED_DIP_CELSIUS) return next;
  return { ...next, status: "reached", remainingTimeMs: 0 };
}

export function formatReadyIn(remainingTimeMs: number | null | undefined): string | null {
  if (typeof remainingTimeMs !== "number" || !Number.isFinite(remainingTimeMs) || remainingTimeMs <= 0) {
    return null;
  }
  const totalSeconds = Math.ceil(remainingTimeMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/**
 * The top-bar heat-up label, or null for the normal state label. Decaid
 * reports a warming DE1 as plain `idle`, so the plugin, not the machine state,
 * says whether it is still heating. Frames also arrive while asleep; those are
 * ignored.
 */
export function heatUpLabel(frame: TimeToReadyFrame | null | undefined, state: MachineState): string | null {
  if (!frame || !(state === "idle" || WORKING.has(state))) return null;
  if (frame.status === "heating") {
    const left = formatReadyIn(frame.remainingTimeMs);
    return left ? `Ready in ${left}` : "Heating";
  }
  return frame.status === "insufficient_data" ? "Heating" : null;
}

/** The plugin's latest frame; null after 10 s without one, so a dropped socket shows no stale countdown. */
export function useTimeToReady() {
  const [frame, setFrame] = useState<TimeToReadyFrame | null>(null);
  const expiry = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(expiry.current), []);
  useJsonSocket<TimeToReadyFrame>("/plugins/time-to-ready.reaplugin/timeToReady", (next) => {
    setFrame(next);
    window.clearTimeout(expiry.current);
    expiry.current = window.setTimeout(() => setFrame(null), 10_000);
  });
  return frame;
}
