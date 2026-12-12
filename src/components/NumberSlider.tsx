import { useId, useRef, useState } from "react";
import { clamp, round, type Range } from "./nudge";
import "./NumberSlider.css";

/** Preview locally while dragging; upload the workflow only on release. */
export function NumberSlider({ label, value, range, disabled, ruled, onCommit }: {
  label: string;
  value: number | undefined;
  range: Range;
  disabled?: boolean;
  ruled?: boolean;
  onCommit: (value: number, settled: () => void) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const pending = useRef<number | null>(null);
  const available = value !== undefined && Number.isFinite(value);
  const locked = disabled || !available || saving;
  const shown = draft ?? (available ? value : undefined);
  const cancel = () => { pending.current = null; setDraft(null); };
  const commit = () => {
    const next = pending.current;
    pending.current = null;
    if (locked || next === null || next === value) { setDraft(null); return; }
    setSaving(true);
    onCommit(next, () => { setSaving(false); setDraft(null); });
  };

  return (
    <div className={`dial dial--slider ${ruled ? "dial--ruled" : ""}`} aria-busy={saving}>
      <div className="slider__heading">
        <label className="lbl" htmlFor={id}>{label}</label>
        <output className="dial__v num" htmlFor={id}>{shown === undefined ? "—" : shown.toFixed(range.places)}</output>
      </div>
      <input id={id} className="slider__input" type="range"
        min={range.min} max={range.max} step={range.step}
        value={shown ?? range.min} disabled={locked}
        onChange={(event) => {
          if (locked) return;
          const raw = Number(event.currentTarget.value);
          const next = clamp(round(range.min + Math.round((raw - range.min) / range.step) * range.step, range.places), range.min, range.max);
          pending.current = next;
          setDraft(next);
        }}
        onPointerUp={commit} onPointerCancel={cancel} onBlur={commit}
        onKeyUp={(event) => {
          if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(event.key)) commit();
        }}
        onKeyDown={(event) => { if (event.key === "Escape") cancel(); }}
      />
      <div className="slider__bounds num" aria-hidden="true"><span>{range.min.toFixed(range.places)}</span><span>{range.max.toFixed(range.places)}</span></div>
    </div>
  );
}
