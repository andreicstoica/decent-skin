/** Loaded on the machine. Not the cobalt fill, which is the choice being browsed. */
export function InUseBadge({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`inuse-badge${compact ? " inuse-badge--compact" : ""}`}>
      In use
    </span>
  );
}
