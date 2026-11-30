import { useState } from "react";
import { useJsonSocket } from "./useJsonSocket";

/**
 * A frame from the `time-to-ready.reaplugin` plugin, forwarded over
 * `/ws/v1/plugins/time-to-ready.reaplugin/timeToReady`. `remainingTimeMs` is
 * null until the recent heating rate is established, and for `not_heating`.
 */
export interface TimeToReadyFrame {
  remainingTimeMs?: number | null;
  heatingRate?: number | null;
  status?: "heating" | "not_heating" | "insufficient_data" | (string & {});
  message?: string | null;
}

/** Formats a remaining time as "m:ss", or null when there is no countdown yet. */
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
 * The "Ready in m:ss" label for a heating machine, or null to fall back to the
 * temperature pair. `not_heating` and `insufficient_data` have no countdown.
 */
export function timeToReadyLabel(frame: TimeToReadyFrame | null | undefined): string | null {
  if (!frame || frame.status !== "heating") return null;
  return formatReadyIn(frame.remainingTimeMs);
}

export function useTimeToReady() {
  const [frame, setFrame] = useState<TimeToReadyFrame | null>(null);
  useJsonSocket<TimeToReadyFrame>("/plugins/time-to-ready.reaplugin/timeToReady", setFrame);
  return frame;
}
