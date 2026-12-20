import { clamp } from "../nudge";
import "./ProgressBar.css";

export type ProgressTone = "default" | "low" | "urgent";

/**
 * Passive full-height goal/level bar with a clipped high-contrast fill overlay.
 * Use for read-only progress (tank depth, shots since clean), never as a dragger.
 */
export function ProgressBar({
  label,
  value,
  fraction,
  marker,
  tone = "default",
}: {
  label: string;
  value: string;
  fraction: number;
  marker?: number;
  tone?: ProgressTone;
}) {
  const safe = Number.isFinite(fraction) ? clamp(fraction, 0, 1) : 0;
  const percent = safe * 100;
  const mark = marker !== undefined && Number.isFinite(marker) ? clamp(marker, 0, 1) * 100 : null;
  const toneClass = tone === "default" ? "" : `progress--${tone}`;

  const row = (
    <span className="progress__row">
      <span className="progress__label">{label}</span>
      <span className="progress__value num">{value}</span>
    </span>
  );

  return (
    <div
      className={`progress ${toneClass}`.trim()}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percent)}
      aria-valuetext={value}
    >
      {row}
      <span
        className="progress__overlay"
        aria-hidden="true"
        style={{ clipPath: `inset(0 ${(100 - percent).toFixed(2)}% 0 0)` }}
      >
        {row}
      </span>
      {mark !== null && (
        <span className="progress__mark" aria-hidden="true" style={{ left: `${mark}%` }} />
      )}
    </div>
  );
}
