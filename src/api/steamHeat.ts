/** Close enough to the target to steam. Not yet measured on a DE1. */
const READY_WITHIN_CELSIUS = 5;
/** Once ready, stay ready through the dips of a heater holding temperature. */
const HOLD_WITHIN_CELSIUS = 10;

export interface SteamHeat {
  target: number;
  ready: boolean;
}

/** Whether the steam heater is warm enough, given the last answer for the same target. */
export function steamReady(previous: SteamHeat | null, temperature: number, target: number): boolean {
  const held = previous?.ready && previous.target === target;
  return temperature >= target - (held ? HOLD_WITHIN_CELSIUS : READY_WITHIN_CELSIUS);
}

/** Uses the wider margin, so it never contradicts a "Ready" shown just before. */
export function steamStartedCold(startTemperature: number | null, target = 0): startTemperature is number {
  return startTemperature !== null && startTemperature < target - HOLD_WITHIN_CELSIUS;
}
