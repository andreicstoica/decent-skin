/**
 * Whether a finished shot is short enough to discard: deleted from the shot log
 * and never shown the "How was that shot?" rating screen. A threshold of 0 (or
 * less) disables the filter, keeping every shot.
 */
export function shouldDiscardShot(durationSec: number, minShotSeconds: number): boolean {
  return minShotSeconds > 0 && durationSec <= minShotSeconds;
}

interface TimedMeasurement {
  machine?: { timestamp?: string; state?: { substate?: string } };
}

const EXTRACTING = new Set(["preinfusion", "pouring"]);

function span(times: number[]): number | null {
  return times.length < 2 ? null : (Math.max(...times) - Math.min(...times)) / 1000;
}

/**
 * Shot length from the stored record, so a browser that joined mid-shot
 * cannot under-measure it. Prefers the extraction frames; falls back to every
 * timed frame. Null when the record has fewer than two timestamps.
 */
export function storedShotSeconds(measurements: readonly TimedMeasurement[] | undefined): number | null {
  const timed = (measurements ?? [])
    .map((m) => ({ t: m.machine?.timestamp ? Date.parse(m.machine.timestamp) : Number.NaN, s: m.machine?.state?.substate }))
    .filter((m) => Number.isFinite(m.t));
  return span(timed.filter((m) => m.s && EXTRACTING.has(m.s)).map((m) => m.t)) ?? span(timed.map((m) => m.t));
}
