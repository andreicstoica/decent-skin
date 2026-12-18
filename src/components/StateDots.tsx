import { memo } from "react";

const COLS = 40;
const ROWS = 5;

// Rank once so a rising temperature adds cells without reshuffling the lit ones.
const cells = Array.from({ length: COLS * ROWS }, (_, i) => {
  const x = Math.floor(i / ROWS);
  const y = i % ROWS;
  const noise = ((i * 73 + x * x * 13) % 101) / 101;
  return { x, y, noise, rank: x + (2 - y) * 0.6 + noise * 6 };
}).sort((a, b) => a.rank - b.rank);

function thermalFill(current: number, target: number) {
  // Temperature alone can't confirm readiness during the final soak.
  if (!Number.isFinite(current) || !Number.isFinite(target) || target <= 22) return 0;
  return Math.min(0.97, Math.max(0, (current - 22) / (target - 22)));
}

export const StateDots = memo(function StateDots({ ready, temperature, target }: {
  ready: boolean;
  temperature: number | null;
  target: number;
}) {
  const fraction = ready ? 1 : thermalFill(temperature ?? 0, target);
  const count = Math.round(fraction * cells.length);
  return (
    <svg className="dots" viewBox="0 0 159 19" aria-hidden="true">
      {cells.map(({ x, y, noise }, i) => {
        const depth = count - i;
        const edge = !ready && depth > 0 && depth <= 16;
        const tone = ready ? "ok" : depth <= 0 ? "rule"
          : edge && fraction > 0.35 ? "heat"
          : depth < 12 + 45 * fraction + noise * 12 && fraction > 0.65 ? "ember" : "accent-text";
        return (
          <rect key={i} x={x * 4} y={y * 4} width="3" height="3" rx=".45"
            fill={`hsl(var(--${tone}))`}
            opacity={ready || depth <= 0 ? 1 : 0.42 + noise * 0.58}
            className={edge ? "dots__edge" : undefined}
            style={edge ? { animationDelay: `-${Math.round(1500 * noise + y * 110)}ms` } : undefined}
          />
        );
      })}
    </svg>
  );
});
