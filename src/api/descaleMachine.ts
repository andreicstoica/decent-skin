import type { MachineState } from "./types";

export type DescaleStepId = "mix" | "position" | "running" | "rinse";

export const DESCALE_STEPS: readonly DescaleStepId[] = ["mix", "position", "running", "rinse"];

export type DescaleCancelState =
  | { kind: "none" }
  | { kind: "confirming" }
  | { kind: "stopping" }
  | { kind: "stop-failed" };

export type DescaleStepState =
  | { kind: "check" }
  | { kind: "run"; ran: boolean; stoppedEarly: boolean };

export type DescaleWizardState =
  | {
      phase: "step";
      stepIndex: number;
      stepState: DescaleStepState;
      cancel: DescaleCancelState;
    }
  | { phase: "done"; cancel: DescaleCancelState };

export type DescaleWizardEvent =
  | { type: "advance" }
  | { type: "machine-state"; machineState: MachineState }
  | { type: "stop-early" }
  | { type: "stop-early-failed" }
  | { type: "open-cancel" }
  | { type: "keep-going" }
  | { type: "start-cancel-stop" }
  | { type: "cancel-stop-failed" };

export function initialDescaleStepState(step: DescaleStepId): DescaleStepState {
  if (step === "running" || step === "rinse") {
    return { kind: "run", ran: false, stoppedEarly: false };
  }
  return { kind: "check" };
}

export function awaitedDescaleMachineState(step: DescaleStepId): "descaling" | "flush" | null {
  if (step === "running") return "descaling";
  if (step === "rinse") return "flush";
  return null;
}

export function initialDescaleWizardState(): DescaleWizardState {
  return {
    phase: "step",
    stepIndex: 0,
    stepState: initialDescaleStepState("mix"),
    cancel: { kind: "none" },
  };
}

function advanceStep(state: Extract<DescaleWizardState, { phase: "step" }>): DescaleWizardState {
  const nextIndex = state.stepIndex + 1;
  const nextStep = DESCALE_STEPS[nextIndex];
  if (!nextStep) {
    return { phase: "done", cancel: { kind: "none" } };
  }
  return {
    phase: "step",
    stepIndex: nextIndex,
    stepState: initialDescaleStepState(nextStep),
    cancel: state.cancel,
  };
}

export function reduceDescaleWizard(
  state: DescaleWizardState,
  event: DescaleWizardEvent,
): DescaleWizardState {
  switch (event.type) {
    case "advance": {
      if (state.phase !== "step") return state;
      return advanceStep(state);
    }

    case "machine-state": {
      if (state.phase !== "step" || state.cancel.kind !== "none") return state;
      const step = DESCALE_STEPS[state.stepIndex];
      if (!step || state.stepState.kind !== "run") return state;
      const awaited = awaitedDescaleMachineState(step);
      if (!awaited) return state;

      if (event.machineState === awaited) {
        if (state.stepState.ran && !state.stepState.stoppedEarly) return state;
        return {
          ...state,
          stepState: { kind: "run", ran: true, stoppedEarly: false },
        };
      }

      if (event.machineState === "idle" && state.stepState.ran) {
        if (state.stepState.stoppedEarly) {
          return {
            ...state,
            stepState: { kind: "run", ran: false, stoppedEarly: false },
          };
        }
        // On rinse, let the user run another flush if desired and tap Finish when clear.
        if (step === "rinse") return state;
        return advanceStep(state);
      }

      return state;
    }

    case "stop-early": {
      if (state.phase !== "step" || state.stepState.kind !== "run") return state;
      return {
        ...state,
        stepState: { ...state.stepState, stoppedEarly: true },
      };
    }

    case "stop-early-failed": {
      if (state.phase !== "step" || state.stepState.kind !== "run") return state;
      return {
        ...state,
        stepState: { ...state.stepState, stoppedEarly: false },
      };
    }

    case "open-cancel": {
      if (state.phase === "done") return state;
      if (state.cancel.kind === "stopping") return state;
      return { ...state, cancel: { kind: "confirming" } };
    }

    case "keep-going": {
      if (state.cancel.kind === "none" || state.cancel.kind === "stopping") return state;
      return { ...state, cancel: { kind: "none" } };
    }

    case "start-cancel-stop": {
      return { ...state, cancel: { kind: "stopping" } };
    }

    case "cancel-stop-failed": {
      return { ...state, cancel: { kind: "stop-failed" } };
    }
  }
}
