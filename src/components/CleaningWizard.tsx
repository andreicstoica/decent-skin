import { useCallback, useEffect, useRef, useState } from "react";
import type { MachineState } from "../api/types";
import { useMachineCommand, useMarkCleaned } from "../api/useMaintenance";
import { cleaningSteps, type CleaningKind, type CleaningStepId } from "../api/cleaningPlan";
import { useCleaning } from "../api/useCleaning";
import "./CleaningWizard.css";

function stepTitle(step: CleaningStepId): string {
  switch (step) {
    case "prepare": return "Prepare";
    case "cycle": return "Cycle";
    case "cycle1": return "Cycle 1";
    case "cycle2": return "Cycle 2";
    case "dump": return "Dump and rinse";
    case "flush": return "Flush";
    case "refit": return "Refit";
    case "finalFlush": return "Final flush";
  }
}

const CYCLE_STEPS: ReadonlySet<CleaningStepId> = new Set(["cycle", "cycle1", "cycle2"]);

type CycleStatus = "waiting" | "running" | "done";

export function CleaningWizard({ state, onClose, onFinished }: {
  state: MachineState;
  onClose: () => void;
  /** Finish after a completed clean; defaults to onClose. */
  onFinished?: () => void;
}) {
  const { load, restore, loading, restoring, loadError, restoreError, noProfile, loaded } = useCleaning();
  const command = useMachineCommand();
  const markCleaned = useMarkCleaned();

  const [kind, setKind] = useState<CleaningKind | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [confirming, setConfirming] = useState(false);
  // Once Stop cleaning is tapped, machine transitions no longer advance the
  // flow, so a stopped last cycle is not counted as a finished clean.
  const [cancelling, setCancelling] = useState(false);
  const [stopFailed, setStopFailed] = useState(false);
  const [dumped, setDumped] = useState(false);
  // Whether the machine ran the mode the current step waits for.
  const [ran, setRan] = useState(false);
  // A Stop tapped here ends the run early; that idle must not count as done.
  const [stoppedEarly, setStoppedEarly] = useState(false);
  const [prevState, setPrevState] = useState<MachineState>(state);

  const steps = kind ? cleaningSteps(kind) : [];
  const current = kind && stepIndex < steps.length ? steps[stepIndex] : undefined;
  const done = kind !== null && stepIndex >= steps.length;
  const awaits = current === undefined ? null : CYCLE_STEPS.has(current) ? "espresso" : current === "flush" || current === "finalFlush" ? "flush" : null;

  const advance = useCallback(() => {
    setStepIndex((index) => index + 1);
    setDumped(false);
    setRan(false);
    setStoppedEarly(false);
  }, []);

  if (state !== prevState) {
    setPrevState(state);
    if (state === awaits) setRan(true);
    // A cycle or the first flush ends when the machine drops back to idle; the
    // final flush waits for "Done flushing", since one flush may be too short.
    if (state === "idle" && ran && stoppedEarly) {
      setRan(false);
      setStoppedEarly(false);
    } else if (state === "idle" && ran && current !== "finalFlush" && !cancelling) advance();
  }

  // Entering Done restores the espresso profile and (full only) marks cleaned.
  const doneFired = useRef(false);
  useEffect(() => {
    if (!done) {
      doneFired.current = false;
      return;
    }
    if (doneFired.current) return;
    doneFired.current = true;
    if (kind === "full") markCleaned.mutate();
    void restore();
  }, [done, kind, markCleaned, restore]);

  // Cancel waits for a profile write in flight, or the cleaning profile could
  // land after the wizard closed and never be restored.
  const loadingRef = useRef(loading);
  useEffect(() => { loadingRef.current = loading; }, [loading]);

  // Escape opens the same confirmation as Cancel.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !loadingRef.current) setConfirming(true);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const handleLoad = async () => {
    if (await load()) advance();
  };

  const confirmCancel = async () => {
    setCancelling(true);
    setStopFailed(false);
    if (state === "espresso" || state === "flush") {
      try {
        await command.mutateAsync("idle");
      } catch {
        setStopFailed(true);
        return;
      }
    }
    if (loaded && !(await restore())) return; // restoreError shown, stay open
    onClose();
  };

  // While a stop or restore is in flight, the user cannot back out of
  // cancelling, or the idle transition could finish the clean.
  const stopping = command.isPending || restoring;

  const stopEarly = () => {
    setStoppedEarly(true);
    command.mutate("idle", { onError: () => setStoppedEarly(false) });
  };

  const keepGoing = () => {
    setConfirming(false);
    setCancelling(false);
    setStopFailed(false);
  };

  // Telemetry can miss a transition, so a step the machine is not running can
  // be skipped by hand.
  const canSkip = state !== "espresso" && state !== "flush";

  const count = kind === null ? "Cleaning" : done ? "Done" : `Step ${stepIndex + 1} of ${steps.length}`;

  const cycleStatus: CycleStatus =
    state === "espresso" ? "running" : ran && state === "idle" ? "done" : "waiting";

  return (
    <div className="clean" role="dialog" aria-modal="true" aria-label="Clean the machine">
      <div className="clean__card">
        <header className="clean__head">
          <span className="clean__count">{count}</span>
          <button
            type="button"
            className="clean__cancel"
            disabled={loading || stopping}
            onClick={() => (confirming ? keepGoing() : setConfirming(true))}
          >
            Cancel
          </button>
        </header>

        {confirming ? (
          <div className="clean__body">
            <h2 className="clean__title">Stop cleaning?</h2>
            {stopFailed && (
              <p className="clean__err" role="alert">Could not stop the machine. Stop it at the group head.</p>
            )}
            {restoreError ? (
              <>
                <p className="clean__err" role="alert">Could not restore your espresso profile.</p>
                <div className="clean__actions">
                  <button type="button" className="btn" onClick={() => void confirmCancel()}>
                    Try again
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="clean__sub">Your espresso profile will be restored.</p>
                <div className="clean__actions">
                  <button type="button" className="btn btn--quiet" disabled={stopping} onClick={keepGoing}>
                    Keep going
                  </button>
                  <button
                    type="button"
                    className="btn btn--danger"
                    disabled={restoring || command.isPending}
                    onClick={() => void confirmCancel()}
                  >
                    {restoring || command.isPending ? "Stopping…" : "Stop cleaning"}
                  </button>
                </div>
              </>
            )}
          </div>
        ) : kind === null ? (
          <div className="clean__body">
            <h2 className="clean__title">Clean the machine</h2>
            <p className="clean__sub">Choose how thorough you want to be.</p>
            <div className="clean__choices">
              <button type="button" className="clean__choice" onClick={() => { setKind("full"); setStepIndex(0); }}>
                <span className="clean__choice-title">Full clean</span>
                <span className="clean__choice-sub">With Cafiza · two cycles</span>
              </button>
              <button type="button" className="clean__choice" onClick={() => { setKind("light"); setStepIndex(0); }}>
                <span className="clean__choice-title">Light clean</span>
                <span className="clean__choice-sub">Water only · one cycle</span>
              </button>
            </div>
          </div>
        ) : done ? (
          <div className="clean__body">
            <h2 className="clean__title">Cleaning complete</h2>
            {restoreError ? (
              <>
                <p className="clean__err" role="alert">Could not restore your espresso profile.</p>
                <div className="clean__actions">
                  <button type="button" className="btn" onClick={() => void restore()}>
                    Try again
                  </button>
                </div>
              </>
            ) : !loaded ? (
              <>
                <p className="clean__sub">Your espresso profile is back. You're all set.</p>
                {markCleaned.isError && <p className="clean__err" role="alert">Could not mark the machine cleaned.</p>}
                <div className="clean__actions">
                  <button type="button" className="btn" onClick={onFinished ?? onClose}>
                    Finish
                  </button>
                </div>
              </>
            ) : (
              <p className="clean__sub">Restoring your espresso profile…</p>
            )}
          </div>
        ) : (
          <div className="clean__body">
            <h2 className="clean__title">{stepTitle(current!)}</h2>
            {current === "prepare" ? (
              <>
                <p className="clean__sub">
                  {kind === "full"
                    ? "Put the blind basket in the portafilter, add about 3 g (half a teaspoon) of Cafiza, lock it in."
                    : "Put the blind basket in the portafilter. No Cafiza."}
                </p>
                {noProfile && (
                  <p className="clean__err" role="alert">
                    No cleaning profile found. In Decaid, restore the Cleaning/Forward Flush x5 profile, then try again.
                  </p>
                )}
                {loadError && (
                  <p className="clean__err" role="alert">Could not load the cleaning profile. Try again.</p>
                )}
                <div className="clean__actions">
                  <button type="button" className="btn" disabled={loading} onClick={() => void handleLoad()}>
                    {loading ? "Loading…" : "Load cleaning profile"}
                  </button>
                </div>
              </>
            ) : CYCLE_STEPS.has(current!) ? (
              <>
                <p className="clean__sub">Press the espresso button on the group head. The machine runs Decent's Forward Flush x5: five pressure pulses, about 2 min 20 sec.</p>
                <div className="clean__live">
                  <span className={`clean__state ${cycleStatus === "running" ? "clean__state--running" : cycleStatus === "done" ? "clean__state--done" : ""}`}>
                    {cycleStatus === "waiting" ? "Waiting for the group head" : cycleStatus === "running" ? "Running" : "Done"}
                  </span>
                  {cycleStatus === "running" && (
                    <button
                      type="button"
                      className="btn btn--danger"
                      disabled={command.isPending}
                      onClick={stopEarly}
                    >
                      Stop
                    </button>
                  )}
                </div>
                {command.isError && <p className="clean__err" role="alert">Could not stop the machine.</p>}
                {canSkip && (
                  <div className="clean__actions">
                    <button type="button" className="btn btn--quiet" onClick={advance}>
                      Skip
                    </button>
                  </div>
                )}
              </>
            ) : current === "dump" ? (
              <>
                <p className="clean__sub">Remove the portafilter, dump the cleaning water, rinse the basket and portafilter.</p>
                <div className="clean__actions">
                  <button
                    type="button"
                    className={`btn btn--quiet ${dumped ? "clean__confirmed" : ""}`}
                    aria-pressed={dumped}
                    onClick={() => setDumped(true)}
                  >
                    {dumped ? "✓ Dumped and rinsed" : "I dumped and rinsed it"}
                  </button>
                  <button type="button" className="btn" disabled={!dumped} onClick={advance}>
                    Next
                  </button>
                </div>
              </>
            ) : current === "flush" || current === "finalFlush" ? (
              <>
                <p className="clean__sub">
                  {current === "flush"
                    ? "Flush the group to clear any remaining water."
                    : "Remove the portafilter and flush for about 20 seconds, until the water runs clear. Flush again if yours is shorter."}
                </p>
                {command.isError && <p className="clean__err" role="alert">Could not flush the group.</p>}
                <div className="clean__actions">
                  {state === "flush" ? (
                    <button
                      type="button"
                      className="btn btn--danger"
                      disabled={command.isPending}
                      onClick={stopEarly}
                    >
                      Stop
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn"
                      disabled={command.isPending}
                      onClick={() => command.mutate("flush")}
                    >
                      Flush group
                    </button>
                  )}
                  {current === "finalFlush" && ran && state === "idle" ? (
                    <button type="button" className="btn btn--quiet" onClick={advance}>
                      Done flushing
                    </button>
                  ) : canSkip && (
                    <button type="button" className="btn btn--quiet" onClick={advance}>
                      Skip
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <p className="clean__sub">Put the blind basket back with clean water only, no Cafiza.</p>
                <div className="clean__actions">
                  <button type="button" className="btn" onClick={advance}>
                    Next
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
