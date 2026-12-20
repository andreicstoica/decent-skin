import { useId, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { clamp, round, type Range } from "../nudge";
import "./NumberSlider.css";

const MAX_STRETCH_PX = 28;

function rubberBand(over: number, dimension: number) {
  return Math.sign(over) * (1 - 1 / ((Math.abs(over) * 0.55) / dimension + 1)) * dimension;
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** Preview locally while dragging; upload the workflow only on release. */
export function NumberSlider({
  label,
  value,
  range,
  disabled,
  ruled,
  variant = "dial",
  unit,
  zeroLabel,
  onPreview,
  onCommit,
}: {
  label: string;
  value: number | undefined;
  range: Range;
  disabled?: boolean;
  ruled?: boolean;
  variant?: "dial" | "field";
  unit?: string;
  zeroLabel?: string;
  onPreview?: (draft: number | null) => void;
  onCommit: (value: number, settled: () => void) => void;
}) {
  const id = useId();
  const controlRef = useRef<HTMLDivElement>(null);
  const visualRef = useRef<HTMLDivElement>(null);
  const activePointer = useRef<number | null>(null);
  const stretched = useRef(false);
  const pending = useRef<number | null>(null);
  const [draft, setDraft] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [saving, setSaving] = useState(false);

  const available = value !== undefined && Number.isFinite(value);
  const locked = disabled || !available || saving;
  const shown = draft ?? (available ? value : undefined);
  const span = range.max - range.min;
  const fraction = shown === undefined || span <= 0 ? 0 : clamp((shown - range.min) / span, 0, 1);
  const showLabel = shown === 0 && zeroLabel !== undefined;
  const display = showLabel ? zeroLabel : shown?.toFixed(range.places) ?? "—";

  const clearStretchStyles = () => {
    const el = visualRef.current;
    if (!el) return;
    el.style.transition = "";
    el.style.transform = "";
    el.style.transformOrigin = "";
  };

  const resetStretch = (animate: boolean) => {
    activePointer.current = null;
    setDragging(false);
    const el = visualRef.current;
    if (!el) return;
    if (!stretched.current) {
      clearStretchStyles();
      return;
    }
    stretched.current = false;
    if (!animate || prefersReducedMotion()) {
      clearStretchStyles();
      return;
    }
    el.style.transition = "transform 280ms var(--ease-out)";
    el.style.transform = "scaleX(1) scaleY(1)";
  };

  const cancel = () => {
    pending.current = null;
    setDraft(null);
    onPreview?.(null);
    resetStretch(true);
  };

  const commit = () => {
    const next = pending.current;
    pending.current = null;
    resetStretch(true);
    if (locked || next === null || next === value) {
      setDraft(null);
      onPreview?.(null);
      return;
    }
    setSaving(true);
    onCommit(next, () => {
      setSaving(false);
      setDraft(null);
      onPreview?.(null);
    });
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLInputElement>) => {
    if (locked) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (activePointer.current !== null) return;
    activePointer.current = event.pointerId;
    setDragging(true);
    if (visualRef.current) {
      visualRef.current.style.transition = "none";
    }
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLInputElement>) => {
    if (locked || activePointer.current !== event.pointerId || prefersReducedMotion()) return;
    const control = controlRef.current;
    const visual = visualRef.current;
    if (!control || !visual) return;
    const rect = control.getBoundingClientRect();
    const width = rect.width;
    if (width <= 0) return;
    let over = 0;
    if (event.clientX < rect.left) over = event.clientX - rect.left;
    else if (event.clientX > rect.right) over = event.clientX - rect.right;
    if (over === 0) {
      if (stretched.current) {
        stretched.current = false;
        visual.style.transition = "none";
        visual.style.transform = "scaleX(1) scaleY(1)";
      }
      return;
    }
    stretched.current = true;
    const raw = rubberBand(over, width);
    const clamped = Math.sign(raw) * Math.min(MAX_STRETCH_PX, Math.abs(raw));
    const scaleX = 1 + Math.abs(clamped) / width;
    const scaleY = 1 - 0.3 * Math.min(1, Math.abs(clamped) / 40);
    visual.style.transition = "none";
    visual.style.transformOrigin = over > 0 ? "left center" : "right center";
    visual.style.transform = `scaleX(${scaleX.toFixed(4)}) scaleY(${scaleY.toFixed(4)})`;
  };

  const isField = variant === "field";
  const thumbLeft = `calc(14px + ${fraction} * (100% - 28px))`;

  return (
    <div
      className={
        isField
          ? "field field--slider"
          : `dial dial--slider ${ruled ? "dial--ruled" : ""}`
      }
      aria-busy={saving}
    >
      <div className="slider__heading">
        <label className={isField ? "row__title" : "lbl"} htmlFor={id}>
          {label}
        </label>
        <output className="dial__v num" htmlFor={id}>
          {display}
          {unit && shown !== undefined && !showLabel && <span className="slider__unit"> {unit}</span>}
        </output>
      </div>
      <div
        ref={controlRef}
        className={`slider__control ${dragging ? "slider__control--drag" : ""}`}
      >
        <input
          id={id}
          className="slider__input"
          aria-valuetext={showLabel ? zeroLabel : undefined}
          type="range"
          aria-label={unit ? `${label} ${unit}` : undefined}
          min={range.min}
          max={range.max}
          step={range.step}
          value={shown ?? range.min}
          disabled={locked}
          onChange={(event) => {
            if (locked) return;
            const raw = Number(event.currentTarget.value);
            const next = clamp(
              round(range.min + Math.round((raw - range.min) / range.step) * range.step, range.places),
              range.min,
              range.max,
            );
            pending.current = next;
            setDraft(next);
            onPreview?.(next);
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={commit}
          onPointerCancel={cancel}
          onLostPointerCapture={() => {
            if (activePointer.current !== null) resetStretch(true);
          }}
          onBlur={commit}
          onKeyUp={(event) => {
            if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"].includes(event.key)) {
              commit();
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") cancel();
          }}
        />
        <div
          ref={visualRef}
          className="slider__visual"
          aria-hidden="true"
          onTransitionEnd={(event) => {
            if (event.target === visualRef.current && !stretched.current) {
              clearStretchStyles();
            }
          }}
        >
          <div className="slider__track">
            <div
              className="slider__fill"
              style={{ transform: `scaleX(${fraction})` }}
            />
          </div>
          <div className="slider__thumb" style={{ left: thumbLeft }} />
        </div>
      </div>
      <div className="slider__bounds num" aria-hidden="true">
        <span>{range.min === 0 && zeroLabel ? zeroLabel : range.min.toFixed(range.places)}</span>
        <span>{range.max.toFixed(range.places)}</span>
      </div>
    </div>
  );
}
