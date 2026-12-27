import { useEffect, useRef, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { clamp, round, useNudge, type Range } from "../nudge";

const HOLD_DELAY_MS = 400;
const HOLD_INTERVAL_MS = 60;

/**
 * Step once on primary pointer down, wait 400ms, then repeat every 60ms.
 * Keyboard Enter/Space and synthetic clicks (detail === 0) stay on onClick.
 */
function useHoldRepeat(action: (() => void) | undefined) {
  const latest = useRef(action);
  const delayTimer = useRef<number | undefined>(undefined);
  const repeatTimer = useRef<number | undefined>(undefined);
  const handledByPointer = useRef(false);

  useEffect(() => {
    latest.current = action;
  }, [action]);

  const stop = (clearPointerFlag = false) => {
    window.clearTimeout(delayTimer.current);
    window.clearInterval(repeatTimer.current);
    delayTimer.current = undefined;
    repeatTimer.current = undefined;
    if (clearPointerFlag) handledByPointer.current = false;
  };

  useEffect(() => {
    if (!action) stop(true);
  }, [action]);

  useEffect(() => () => stop(true), []);

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!latest.current) return;
    if (event.button !== 0) return;
    // Touch captures the pointer, which would hide the finger leaving the button.
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    stop(false);
    handledByPointer.current = true;
    latest.current();
    delayTimer.current = window.setTimeout(() => {
      delayTimer.current = undefined;
      latest.current?.();
      repeatTimer.current = window.setInterval(() => {
        if (!latest.current) {
          stop(false);
          return;
        }
        latest.current();
      }, HOLD_INTERVAL_MS);
    }, HOLD_DELAY_MS);
  };

  const onClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    if (event.detail === 0) {
      latest.current?.();
      return;
    }
    if (handledByPointer.current) {
      handledByPointer.current = false;
      return;
    }
    latest.current?.();
  };

  return {
    onPointerDown,
    onPointerUp: () => stop(false),
    onPointerCancel: () => stop(true),
    // Touch fires pointerleave between pointerup and click: keep the flag so that click is ignored.
    onPointerLeave: () => stop(false),
    onBlur: () => stop(true),
    onClick,
  };
}

export function Stepper({
  label,
  value,
  unit,
  less,
  more,
  onLess,
  onMore,
  onTapValue,
  ruled,
}: {
  label: React.ReactNode;
  value: string;
  unit?: string;
  less: string;
  more: string;
  onLess?: () => void;
  onMore?: () => void;
  onTapValue?: () => void;
  ruled?: boolean;
}) {
  const lessHold = useHoldRepeat(onLess);
  const moreHold = useHoldRepeat(onMore);
  const content = (
    <>
      {value}
      {unit && <span className="stepper__unit"> {unit}</span>}
    </>
  );

  return (
    <div className={`dial ${ruled ? "dial--ruled" : ""}`}>
      <span className="lbl">{label}</span>
      <div className="stepper">
        <button
          type="button"
          className="step stepper__less"
          disabled={!onLess}
          aria-label={less}
          {...lessHold}
        >
          −
        </button>
        {onTapValue ? (
          <button type="button" className="dial__v num stepper__v stepper__v--tap" onClick={onTapValue}>
            {content}
          </button>
        ) : (
          <span className="dial__v num stepper__v">{content}</span>
        )}
        <button
          type="button"
          className="step stepper__more"
          disabled={!onMore}
          aria-label={more}
          {...moreHold}
        >
          +
        </button>
      </div>
    </div>
  );
}

/** A stepper bound to one stored number, with the nudge debounce built in. */
export function NumberStepper({
  label,
  value,
  range,
  disabled,
  ruled,
  onCommit,
}: {
  label: string;
  value: number | undefined;
  range: Range;
  disabled?: boolean;
  ruled?: boolean;
  onCommit: (n: number, settled: () => void) => void;
}) {
  const [v, nudge] = useNudge(value, onCommit);
  const step = (dir: number) =>
    v !== undefined && nudge(clamp(round(v + dir * range.step, range.places), range.min, range.max));
  const live = !disabled && v !== undefined;

  return (
    <Stepper
      ruled={ruled}
      label={label}
      value={v === undefined ? "—" : v.toFixed(range.places)}
      less={`Lower ${label}`}
      more={`Raise ${label}`}
      onLess={live && v > range.min ? () => step(-1) : undefined}
      onMore={live && v < range.max ? () => step(1) : undefined}
    />
  );
}
