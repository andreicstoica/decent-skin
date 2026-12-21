import { useEffect, useReducer } from "react";
import type { MachineState } from "../api/types";
import { useMachineCommand } from "../api/useMaintenance";
import {
  DESCALE_STEPS,
  initialDescaleWizardState,
  reduceDescaleWizard,
  type DescaleStepId,
} from "../api/descaleMachine";
import { MaintenanceStage } from "./MaintenanceStage";
import "./CleaningWizard.css";

function descaleStepTitle(step: DescaleStepId): string {
  switch (step) {
    case "mix":
      return "Mix descaler";
    case "position":
      return "Place a catch bowl";
    case "running":
      return "Descaling";
    case "rinse":
      return "Rinse tank and flush";
  }
}

export function DescaleModal({
  state,
  refillRequired = false,
  onClose,
}: {
  state: MachineState;
  refillRequired?: boolean;
  onClose: () => void;
}) {
  const command = useMachineCommand();
  const [wizard, dispatch] = useReducer(reduceDescaleWizard, undefined, initialDescaleWizardState);

  const done = wizard.phase === "done";
  const current = wizard.phase === "step" ? DESCALE_STEPS[wizard.stepIndex] : undefined;
  const confirming = wizard.cancel.kind !== "none";
  const stopFailed = wizard.cancel.kind === "stop-failed";
  const ran = wizard.phase === "step" && wizard.stepState.kind === "run" && wizard.stepState.ran;
  const idle = state === "idle" && !command.isPending;
  const canStart = idle && !refillRequired;

  // A state frame can precede the HTTP response that opens the running step.
  useEffect(() => {
    dispatch({ type: "machine-state", machineState: state });
  }, [state, current, wizard.cancel.kind]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !command.isPending) dispatch({ type: "open-cancel" });
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [command.isPending]);

  const confirmCancel = async () => {
    dispatch({ type: "start-cancel-stop" });
    if (state === "descaling" || state === "flush") {
      try {
        await command.mutateAsync("idle");
      } catch {
        dispatch({ type: "cancel-stop-failed" });
        return;
      }
    }
    onClose();
  };

  const startDescale = () => {
    command.mutate("descaling", {
      onSuccess: () => dispatch({ type: "advance" }),
    });
  };

  const stopEarly = () => {
    dispatch({ type: "stop-early" });
    command.mutate("idle", { onError: () => dispatch({ type: "stop-early-failed" }) });
  };

  const keepGoing = () => dispatch({ type: "keep-going" });

  const count = done
    ? "Done"
    : `Step ${wizard.stepIndex + 1} of ${DESCALE_STEPS.length}`;

  const runStatus =
    state === "descaling" ? "running" : ran && state === "idle" ? "done" : "waiting";

  return (
    <div className="clean" role="dialog" aria-modal="true" aria-label="Descale the machine">
      <div className="clean__card">
        <header className="clean__head">
          <span className="clean__count">{count}</span>
          <button
            type="button"
            className="clean__cancel"
            disabled={command.isPending}
            onClick={() => (done ? onClose() : confirming ? keepGoing() : dispatch({ type: "open-cancel" }))}
          >
            {done ? "Close" : "Cancel"}
          </button>
        </header>

        {confirming ? (
          <div className="clean__body">
            <h2 className="clean__title">Stop descaling?</h2>
            {stopFailed && (
              <p className="clean__err" role="alert">
                Could not stop the machine. Stop it at the group head.
              </p>
            )}
            <p className="clean__sub">
              If descaler is still in the tank, rinse the tank and flush the group with fresh water before brewing.
            </p>
            <div className="clean__actions">
              <button type="button" className="btn btn--quiet" disabled={command.isPending} onClick={keepGoing}>
                Keep going
              </button>
              <button
                type="button"
                className="btn btn--danger"
                disabled={command.isPending}
                onClick={() => void confirmCancel()}
              >
                {command.isPending ? "Stopping…" : "Stop descaling"}
              </button>
            </div>
          </div>
        ) : done ? (
          <div className="clean__body">
            <h2 className="clean__title">Descale complete</h2>
            <p className="clean__sub">Before brewing, complete all fresh-water rinses in your machine's descaling instructions.</p>
            <div className="clean__actions">
              <button type="button" className="btn" onClick={onClose}>
                Finish
              </button>
            </div>
          </div>
        ) : (
          <div className="clean__body">
            <h2 className="clean__title">{descaleStepTitle(current!)}</h2>
            {refillRequired && (current === "position" || current === "rinse") && (
              <p role="status" className="clean__sub">Refill the tank before starting the next cycle.</p>
            )}

            {current === "mix" ? (
              <>
                <MaintenanceStage scene="descale-mix" />
                <p className="clean__sub">
                  Empty the water tank, add 1 L of water and descaler per the manufacturer's directions, then slide the tank back in.
                </p>
                <div className="clean__actions">
                  <button type="button" className="btn" onClick={() => dispatch({ type: "advance" })}>
                    Next
                  </button>
                </div>
              </>
            ) : current === "position" ? (
              <>
                <MaintenanceStage scene="descale-position" />
                <p className="clean__sub">
                  Remove the portafilter and place a large heat-safe bowl under both the group head and the steam wand.
                </p>
                {command.isError && <p className="clean__err" role="alert">Could not start descaling.</p>}
                <div className="clean__actions">
                  <button
                    type="button"
                    className="btn"
                    disabled={!canStart}
                    onClick={startDescale}
                  >
                    {command.isPending ? "Starting…" : "Start descale"}
                  </button>
                </div>
              </>
            ) : current === "running" ? (
              <>
                <MaintenanceStage scene="descale-run" active={runStatus === "running"} />
                <p className="clean__sub">
                  The machine alternates flow through the group head and steam wand. Keep the bowl centered until the cycle stops.
                </p>
                <div className="clean__live">
                  <span className="clean__state-row" role="status" aria-live="polite">
                    <span className={`clean__dot clean__dot--${runStatus}`} aria-hidden="true" />
                    <span className={runStatus === "waiting" || runStatus === "running" ? "status-shimmer" : undefined}>
                      {runStatus === "running"
                        ? "Running descale cycle"
                        : runStatus === "done"
                          ? "Done"
                          : "Waiting for descale"}
                    </span>
                  </span>
                  {runStatus === "running" && (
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
                {idle && (
                  <div className="clean__actions">
                    <button type="button" className="btn btn--quiet" onClick={() => {
                      command.reset();
                      dispatch({ type: "advance" });
                    }}>
                      Skip
                    </button>
                  </div>
                )}
              </>
            ) : (
              <>
                <MaintenanceStage scene="descale-rinse" active={state === "flush"} />
                <p className="clean__sub">
                  Empty the bowl, rinse the tank thoroughly and refill with fresh water, then flush the group until the water runs clear.
                </p>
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
                      disabled={!canStart}
                      onClick={() => command.mutate("flush")}
                    >
                      Flush group
                    </button>
                  )}
                  {idle && (
                    <button type="button" className="btn btn--quiet" onClick={() => dispatch({ type: "advance" })}>
                      {ran ? "Done flushing" : "Skip"}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
