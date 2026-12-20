import { useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { clamp, round, type Range } from "../nudge";
import "./NumberSlider.css";

const MAX_STRETCH_PX = 28;
const DOUBLE_TAP_MS = 320;
const MOVE_TOLERANCE_PX = 8;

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
  defaultValue,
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
  /** Preset default shown as an in-track pip; double-tap snaps to it. */
  defaultValue?: number;
  onPreview?: (draft: number | null) => void;
  onCommit: (value: number, settled: () => void) => void;
}) {
  const id = useId();
  const controlRef = useRef<HTMLDivElement>(null);
  const visualRef = useRef<HTMLDivElement>(null);
  const activePointer = useRef<number | null>(null);
  const stretched = useRef(false);
  const pending = useRef<number | null>(null);
  const tapTimer = useRef<number | undefined>(undefined);
  const lastTap = useRef<{ time: number; x: number; y: number } | null>(null);
  const downAt = useRef<{ x: number; y: number; onThumb: boolean } | null>(null);
  const moved = useRef(false);
  const resetGesture = useRef(false);
  const [draft, setDraft] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [saving, setSaving] = useState(false);

  const clearTapTimer = () => {
    if (tapTimer.current !== undefined) {
      window.clearTimeout(tapTimer.current);
      tapTimer.current = undefined;
    }
  };

  useEffect(() => clearTapTimer, []);

  const available = value !== undefined && Number.isFinite(value);
  const locked = disabled || !available || saving;
  const shown = draft ?? (available ? value : undefined);
  const span = range.max - range.min;
  const fraction = shown === undefined || span <= 0 ? 0 : clamp((shown - range.min) / span, 0, 1);
  const hasDefault =
    defaultValue !== undefined &&
    Number.isFinite(defaultValue) &&
    span > 0 &&
    defaultValue >= range.min &&
    defaultValue <= range.max;
  const defaultFraction = hasDefault ? clamp((defaultValue - range.min) / span, 0, 1) : null;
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
    // Never clear an in-flight draft when disabling the input triggers onBlur.
    if (locked) return;
    if (next === null || next === value) {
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

  const resetToDefault = () => {
    if (locked || !hasDefault || defaultValue === undefined) return;
    const next = clamp(
      round(range.min + Math.round((defaultValue - range.min) / range.step) * range.step, range.places),
      range.min,
      range.max,
    );
    setResetting(next !== shown && !prefersReducedMotion());
    pending.current = next;
    setDraft(next);
    onPreview?.(next);
    commit();
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLInputElement>) => {
    if (locked) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (activePointer.current !== null) return;
    activePointer.current = event.pointerId;
    const rect = controlRef.current?.getBoundingClientRect();
    const thumbX = rect && rect.width > 0 ? rect.left + 20 + fraction * (rect.width - 40) : null;
    const onThumb = thumbX !== null && Math.abs(event.clientX - thumbX) <= 26;
    downAt.current = { x: event.clientX, y: event.clientY, onThumb };
    moved.current = false;
    resetGesture.current = false;
    setResetting(false);
    setDragging(true);
    if (visualRef.current) {
      visualRef.current.style.transition = "none";
    }
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLInputElement>) => {
    if (locked || activePointer.current !== event.pointerId) return;
    if (downAt.current && !moved.current) {
      const dx = event.clientX - downAt.current.x;
      const dy = event.clientY - downAt.current.y;
      if (Math.hypot(dx, dy) > MOVE_TOLERANCE_PX) moved.current = true;
    }
    if (prefersReducedMotion()) return;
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

  const handlePointerUp = (event: ReactPointerEvent<HTMLInputElement>) => {
    const start = downAt.current;
    downAt.current = null;
    if (hasDefault && !moved.current) {
      const now = Date.now();
      const prev = lastTap.current;
      const nearPrev =
        prev !== null &&
        now - prev.time <= DOUBLE_TAP_MS &&
        Math.hypot(event.clientX - prev.x, event.clientY - prev.y) <= 28;
      if (nearPrev) {
        lastTap.current = null;
        clearTapTimer();
        resetGesture.current = true;
        resetToDefault();
        return;
      }
      lastTap.current = { time: now, x: event.clientX, y: event.clientY };
      clearTapTimer();
      tapTimer.current = window.setTimeout(() => {
        lastTap.current = null;
        tapTimer.current = undefined;
      }, DOUBLE_TAP_MS);
      // A click directly on the thumb without dragging is usually the first tap
      // of a double-tap reset; ignore minor off-center nudge so tap 2 isn't locked out.
      if (start?.onThumb) {
        pending.current = null;
        setDraft(null);
        onPreview?.(null);
        resetStretch(true);
        return;
      }
    } else {
      lastTap.current = null;
      clearTapTimer();
    }
    commit();
  };

  const isField = variant === "field";
  const thumbLeft = `calc(20px + ${fraction} * (100% - 40px))`;
  const defaultLeft = defaultFraction === null ? null : `calc(20px + ${defaultFraction} * (100% - 40px))`;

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
        <output className={`dial__v num${dragging ? " slider__value--drag" : ""}`} htmlFor={id}>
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
            setResetting(false);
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
          onPointerUp={handlePointerUp}
          onDoubleClick={() => {
            if (resetGesture.current) {
              resetGesture.current = false;
              return;
            }
            resetToDefault();
          }}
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
          className={`slider__visual${resetting ? " slider__visual--reset" : ""}`}
          aria-hidden="true"
          onTransitionEnd={(event) => {
            if (event.propertyName === "left") setResetting(false);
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
            {defaultLeft && <div className="slider__default" style={{ left: defaultLeft }} />}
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
