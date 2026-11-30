const ABORT_MESSAGES: Readonly<Record<string, string>> = {
  noScale: "Shot blocked: connect the scale",
  tareUnconfirmed: "Shot blocked: the scale did not confirm tare",
};

export function abortMessage(reason: string | null | undefined): string | null {
  if (!reason) return null;
  return ABORT_MESSAGES[reason] ?? null;
}
