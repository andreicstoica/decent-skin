/**
 * Human-readable copy for machine events, kept in a pure module so the mappings
 * can be unit-tested without a running gateway.
 */

/**
 * The reasons a shot can be blocked before it starts, mapped to the message the
 * top bar shows. Reasons not listed here are tolerated and surface nothing.
 */
const ABORT_MESSAGES: Readonly<Record<string, string>> = {
  noScale: "Shot blocked: connect the scale",
  tareUnconfirmed: "Shot blocked: the scale did not confirm tare",
};

/** The top-bar message for a shot-abort reason, or null when there is none. */
export function abortMessage(reason: string | null | undefined): string | null {
  if (!reason) return null;
  return ABORT_MESSAGES[reason] ?? null;
}
