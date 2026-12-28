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
  /** Set by `steadyFrame`, for this warm-up: shortest estimate, highest temperature, and whether the countdown is over. */
  shortestMs?: number;
  shortestAt?: number;
  hottest?: number;
  ranOut?: boolean;
}

const SETTLED_DIP_CELSIUS = 2;
/** One step of the plugin's 10 s rounding. */
const ESTIMATE_GRACE_MS = 10_000;
/** The plugin never estimates less, and repeats this until the target is reached. */
const ESTIMATE_FLOOR_MS = 5_000;

/**
 * The plugin waits for the exact target and starts over as soon as the group
 * dips under it. Count the group as there once it shows the target in whole
 * degrees, then stay reached until a real drop or a new target.
 */
export function holdReached(previous: TimeToReadyFrame | null, next: TimeToReadyFrame): TimeToReadyFrame {
  const { currentTemp, targetTemp } = next;
  if (next.status === "reached" || typeof currentTemp !== "number" || typeof targetTemp !== "number") return next;
  const showsTarget = Math.round(currentTemp) >= Math.round(targetTemp);
  const held = previous?.status === "reached" && previous.targetTemp === targetTemp &&
    currentTemp >= targetTemp - SETTLED_DIP_CELSIUS;
  return showsTarget || held ? { ...next, status: "reached", remainingTimeMs: 0 } : next;
}

/**
 * The plugin rounds to 10 s, raises its estimate when heating slows near the
 * target, and loses it for moments. Only count down, through those gaps, until
 * heating stops, the target changes or the group really cools. An estimate that
 * runs out was wrong, so the countdown is over for this warm-up.
 */
export function steadyFrame(previous: TimeToReadyFrame | null, raw: TimeToReadyFrame): TimeToReadyFrame {
  const next = holdReached(previous, raw);
  const { currentTemp, targetTemp, remainingTimeMs } = next;
  if (next.status === "reached" || next.status === "not_heating" || typeof currentTemp !== "number" || typeof targetTemp !== "number") return next;
  const same = previous?.hottest !== undefined && previous.targetTemp === targetTemp &&
    currentTemp >= previous.hottest - SETTLED_DIP_CELSIUS;
  const hottest = Math.max(currentTemp, same ? previous.hottest! : currentTemp);
  let shortestMs = same ? previous.shortestMs : undefined;
  let shortestAt = same ? previous.shortestAt : undefined;
  const now = Date.now();
  if (next.status === "heating" && typeof remainingTimeMs === "number" && remainingTimeMs > 0 &&
    (shortestMs === undefined || remainingTimeMs < shortestMs)) {
    shortestMs = remainingTimeMs;
    shortestAt = now;
  }
  if (shortestMs === undefined || shortestAt === undefined) return { ...next, hottest };
  const ranOut = (same && previous.ranOut) || shortestMs <= ESTIMATE_FLOOR_MS || now - shortestAt > shortestMs + ESTIMATE_GRACE_MS;
  return { ...next, status: "heating", hottest, shortestMs, shortestAt, ranOut, remainingTimeMs: ranOut ? null : shortestMs };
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
