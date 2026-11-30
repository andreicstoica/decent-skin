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

/** Length from the stored record's own timestamps: a browser can join mid-shot. */
export function storedShotSeconds(measurements: readonly TimedMeasurement[] | undefined): number | null {
  const timed = (measurements ?? [])
    .map((m) => ({ t: m.machine?.timestamp ? Date.parse(m.machine.timestamp) : Number.NaN, s: m.machine?.state?.substate }))
    .filter((m) => Number.isFinite(m.t));
  return span(timed.filter((m) => m.s && EXTRACTING.has(m.s)).map((m) => m.t)) ?? span(timed.map((m) => m.t));
}
