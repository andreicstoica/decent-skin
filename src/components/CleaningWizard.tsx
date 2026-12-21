import { useEffect, useReducer, useRef } from "react";
import type { MachineState } from "../api/types";
import { useMachineCommand, useMarkCleaned } from "../api/useMaintenance";
import { cleaningPulse, cleaningSteps, type CleaningStepId } from "../api/cleaningPlan";
import { useTelemetrySelector } from "../api/telemetryStore";
import {
  CYCLE_STEPS,
  initialCleaningWizardState,
  reduceCleaningWizard,
} from "../api/cleaningMachine";
import { useCleaning } from "../api/useCleaning";
import { MaintenanceStage } from "./MaintenanceStage";
import "./CleaningWizard.css";

function stepTitle(step: CleaningStepId): string {
  switch (step) {
    case "prepare": return "Prepare";
    case "cycle": return "Cycle";
    case "cycle1": return "Cycle 1 of 2";
    case "cycle2": return "Cycle 2 of 2";
    case "dump": return "Dump and rinse";
    case "flush": return "Flush";
    case "refit": return "Refit";
    case "finalFlush": return "Final flush";
  }
}

type CycleStatus = "waiting" | "running" | "done";

export function CleaningWizard({ state, refillRequired = false, onClose, onFinished }: {
  state: MachineState;
  refillRequired?: boolean;
  onClose: () => void;
  /** Finish after a completed clean; defaults to onClose. */
  onFinished?: () => void;
}) {
  const { load, restore, loading, restoring, loadError, restoreError, noProfile, loaded, steps: profileSteps } = useCleaning();
  const frame = useTelemetrySelector(({ snapshot }) =>
    snapshot?.state.state === "espresso" ? snapshot.profileFrame : undefined);
  const progress = state === "espresso" ? cleaningPulse(profileSteps, frame) : null;
  const command = useMachineCommand();
  const markCleaned = useMarkCleaned();

  const [wizard, dispatch] = useReducer(reduceCleaningWizard, undefined, initialCleaningWizardState);

  const done = wizard.phase === "done";
  const kind = wizard.phase === "choose" ? null : wizard.kind;
  const steps = kind ? cleaningSteps(kind) : [];
  const current = wizard.phase === "step" ? steps[wizard.stepIndex] : undefined;
  useEffect(() => {
    dispatch({ type: "machine-state", machineState: state });
  }, [state, current, wizard.cancel.kind]);
  const confirming = wizard.cancel.kind !== "none";
  const stopFailed = wizard.cancel.kind === "stop-failed";
  const ran = wizard.phase === "step" && wizard.stepState.kind === "run" && wizard.stepState.ran;
  const dumped = wizard.phase === "step" && wizard.stepState.kind === "dump" && wizard.stepState.dumped;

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
      if (event.key === "Escape" && !loadingRef.current) dispatch({ type: "open-cancel" });
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const handleLoad = async () => {
    if (await load()) dispatch({ type: "advance" });
  };

  const confirmCancel = async () => {
    dispatch({ type: "start-cancel-stop" });
    if (state === "espresso" || state === "flush") {
      try {
        await command.mutateAsync("idle");
      } catch {
        dispatch({ type: "cancel-stop-failed" });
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
    dispatch({ type: "stop-early" });
    command.mutate("idle", { onError: () => dispatch({ type: "stop-early-failed" }) });
  };

  const keepGoing = () => dispatch({ type: "keep-going" });

  // Telemetry can miss a transition, so a step the machine is not running can
  // be skipped by hand.
  const canSkip = state === "idle" && !stopping;

  const count =
    wizard.phase === "choose"
      ? "Cleaning"
      : wizard.phase === "done"
        ? "Done"
        : `Step ${wizard.stepIndex + 1} of ${steps.length}`;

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
            onClick={() => (confirming ? keepGoing() : dispatch({ type: "open-cancel" }))}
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
        ) : wizard.phase === "choose" ? (
          <div className="clean__body">
            <h2 className="clean__title">Clean the machine</h2>
            <p className="clean__sub">Choose how thorough you want to be.</p>
            <div className="clean__choices">
              <button type="button" className="clean__choice" onClick={() => dispatch({ type: "choose", kind: "full" })}>
                <span className="clean__choice-title">Full clean</span>
                <span className="clean__choice-sub">With Cafiza <span className="inline-sep" aria-hidden="true">•</span> two cycles</span>
              </button>
              <button type="button" className="clean__choice" onClick={() => dispatch({ type: "choose", kind: "light" })}>
                <span className="clean__choice-title">Light clean</span>
                <span className="clean__choice-sub">Water only <span className="inline-sep" aria-hidden="true">•</span> one cycle</span>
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
                <MaintenanceStage scene={kind === "full" ? "prepare-cafiza" : "prepare-water"} />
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
                <MaintenanceStage scene="cycle" active={cycleStatus === "running"} pulse={progress?.pulse} />
                <p className="clean__sub">
                  {cycleStatus === "running"
                    ? "Leave the portafilter locked in until the cycle stops."
                    : "Press the espresso button on the group head. Each cycle takes about 2 min 20 sec."}
                </p>
                <div className="clean__live">
                  <span className="clean__state-row" role="status" aria-live="polite">
                    <span className={`clean__dot clean__dot--${cycleStatus}`} aria-hidden="true" />
                    <span className={cycleStatus === "waiting" || cycleStatus === "running" ? "status-shimmer" : undefined}>
                      {cycleStatus === "waiting" ? "Waiting for the group head" : cycleStatus === "done" ? "Done"
                        : progress ? `${progress.paused ? "Pause after pulse" : "Pulse"} ${progress.pulse} of 5` : "Running"}
                    </span>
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
                    <button type="button" className="btn btn--quiet" onClick={() => dispatch({ type: "advance" })}>
                      Skip
                    </button>
                  </div>
                )}
              </>
            ) : current === "dump" ? (
              <>
                <MaintenanceStage scene="dump" />
                <p className="clean__sub">Remove the portafilter, dump the cleaning water, rinse the basket and portafilter.</p>
                <div className="clean__actions clean__actions--single">
                  <button
                    type="button"
                    className={`btn${dumped ? "" : " btn--quiet"}`}
                    onClick={() => dispatch({ type: dumped ? "advance" : "confirm-dump" })}
                  >
                    {dumped ? "Next" : "I dumped and rinsed it"}
                  </button>
                </div>
              </>
            ) : current === "flush" || current === "finalFlush" ? (
              <>
                <MaintenanceStage scene="flush" active={state === "flush"} />
                <p className="clean__sub">
                  {current === "flush"
                    ? "Flush the group to clear any remaining water."
                    : "Remove the portafilter and flush for about 20 seconds, until the water runs clear. Flush again if yours is shorter."}
                </p>
                {refillRequired && <p role="status" className="clean__sub">Refill the tank before flushing.</p>}
                {command.isError && <p className="clean__err" role="alert">
                  {command.variables === "idle" ? "Could not stop the machine." : "Could not flush the group."}
                </p>}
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
                      disabled={!canSkip || refillRequired}
                      onClick={() => command.mutate("flush")}
                    >
                      Flush group
                    </button>
                  )}
                  {current === "finalFlush" && ran && canSkip ? (
                    <button type="button" className="btn btn--quiet" onClick={() => dispatch({ type: "advance" })}>
                      Done flushing
                    </button>
                  ) : canSkip && (
                    <button type="button" className="btn btn--quiet" onClick={() => dispatch({ type: "advance" })}>
                      Skip
                    </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <MaintenanceStage scene="refit" />
                <p className="clean__sub">Put the blind basket back with clean water only, no Cafiza.</p>
                <div className="clean__actions">
                  <button type="button" className="btn" onClick={() => dispatch({ type: "advance" })}>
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
