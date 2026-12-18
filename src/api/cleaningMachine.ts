import { cleaningSteps, type CleaningKind, type CleaningStepId } from "./cleaningPlan";
import type { MachineState } from "./types";

export interface SavedProfile {
  title?: string;
  beverage_type?: string;
}

export type CleaningIoState =
  | { kind: "idle" }
  | { kind: "loading"; restoreProfile: SavedProfile | null; sent: boolean }
  | { kind: "missing-profile" }
  | { kind: "load-failed"; message: string; restoreProfile: SavedProfile | null; loaded: boolean }
  | { kind: "loaded"; restoreProfile: SavedProfile }
  | { kind: "restoring"; restoreProfile: SavedProfile | null }
  | { kind: "restore-failed"; message: string; restoreProfile: SavedProfile | null };

export function cleaningIoFlags(io: CleaningIoState) {
  return {
    loading: io.kind === "loading",
    restoring: io.kind === "restoring",
    loaded:
      io.kind === "loaded" ||
      io.kind === "restoring" ||
      io.kind === "restore-failed" ||
      (io.kind === "loading" && io.sent) ||
      (io.kind === "load-failed" && io.loaded),
    noProfile: io.kind === "missing-profile",
    loadError: io.kind === "load-failed" ? io.message : null,
    restoreError: io.kind === "restore-failed" ? io.message : null,
  };
}

export type CleaningCancelState =
  | { kind: "none" }
  | { kind: "confirming" }
  | { kind: "stopping" }
  | { kind: "stop-failed" };

export type CleaningStepState =
  | { kind: "prepare" }
  | { kind: "run"; ran: boolean; stoppedEarly: boolean }
  | { kind: "dump"; dumped: boolean }
  | { kind: "refit" };

export type CleaningWizardState =
  | { phase: "choose"; cancel: CleaningCancelState }
  | {
      phase: "step";
      kind: CleaningKind;
      stepIndex: number;
      stepState: CleaningStepState;
      cancel: CleaningCancelState;
    }
  | { phase: "done"; kind: CleaningKind; cancel: CleaningCancelState };

export type CleaningWizardEvent =
  | { type: "choose"; kind: CleaningKind }
  | { type: "advance" }
  | { type: "confirm-dump" }
  | { type: "machine-state"; machineState: MachineState }
  | { type: "stop-early" }
  | { type: "stop-early-failed" }
  | { type: "open-cancel" }
  | { type: "keep-going" }
  | { type: "start-cancel-stop" }
  | { type: "cancel-stop-failed" };

export const CYCLE_STEPS: ReadonlySet<CleaningStepId> = new Set(["cycle", "cycle1", "cycle2"]);

export function initialStepState(step: CleaningStepId): CleaningStepState {
  if (step === "prepare") return { kind: "prepare" };
  if (step === "dump") return { kind: "dump", dumped: false };
  if (step === "refit") return { kind: "refit" };
  return { kind: "run", ran: false, stoppedEarly: false };
}

export function awaitedMachineState(step: CleaningStepId): "espresso" | "flush" | null {
  if (CYCLE_STEPS.has(step)) return "espresso";
  if (step === "flush" || step === "finalFlush") return "flush";
  return null;
}

export function initialCleaningWizardState(): CleaningWizardState {
  return { phase: "choose", cancel: { kind: "none" } };
}

function advanceWizardStep(
  state: Extract<CleaningWizardState, { phase: "step" }>,
): CleaningWizardState {
  const steps = cleaningSteps(state.kind);
  const nextIndex = state.stepIndex + 1;
  if (nextIndex >= steps.length) {
    return { phase: "done", kind: state.kind, cancel: { kind: "none" } };
  }
  const nextStep = steps[nextIndex];
  if (!nextStep) {
    return { phase: "done", kind: state.kind, cancel: { kind: "none" } };
  }
  return {
    phase: "step",
    kind: state.kind,
    stepIndex: nextIndex,
    stepState: initialStepState(nextStep),
    cancel: state.cancel,
  };
}

export function reduceCleaningWizard(
  state: CleaningWizardState,
  event: CleaningWizardEvent,
): CleaningWizardState {
  switch (event.type) {
    case "choose": {
      if (state.phase !== "choose") return state;
      const first = cleaningSteps(event.kind)[0];
      if (!first) return { phase: "done", kind: event.kind, cancel: { kind: "none" } };
      return {
        phase: "step",
        kind: event.kind,
        stepIndex: 0,
        stepState: initialStepState(first),
        cancel: { kind: "none" },
      };
    }
    case "advance":
      return state.phase === "step" ? advanceWizardStep(state) : state;
    case "confirm-dump":
      if (state.phase !== "step" || state.stepState.kind !== "dump") return state;
      return { ...state, stepState: { kind: "dump", dumped: true } };
    case "stop-early":
      if (state.phase !== "step" || state.stepState.kind !== "run") return state;
      return { ...state, stepState: { ...state.stepState, stoppedEarly: true } };
    case "stop-early-failed":
      if (state.phase !== "step" || state.stepState.kind !== "run") return state;
      return { ...state, stepState: { ...state.stepState, stoppedEarly: false } };
    case "open-cancel":
      return state.cancel.kind === "none" ? { ...state, cancel: { kind: "confirming" } } : state;
    case "keep-going":
      return state.cancel.kind === "none" ? state : { ...state, cancel: { kind: "none" } };
    case "start-cancel-stop":
      return { ...state, cancel: { kind: "stopping" } };
    case "cancel-stop-failed":
      return { ...state, cancel: { kind: "stop-failed" } };
    case "machine-state": {
      if (state.phase !== "step" || state.stepState.kind !== "run") return state;
      const step = cleaningSteps(state.kind)[state.stepIndex];
      if (!step) return state;
      const awaits = awaitedMachineState(step);
      if (!awaits) return state;
      if (event.machineState === awaits) {
        return state.stepState.ran
          ? state
          : { ...state, stepState: { ...state.stepState, ran: true } };
      }
      if (event.machineState === "idle" && state.stepState.ran) {
        if (state.stepState.stoppedEarly) {
          return { ...state, stepState: { kind: "run", ran: false, stoppedEarly: false } };
        }
        const cancelling =
          state.cancel.kind === "stopping" || state.cancel.kind === "stop-failed";
        if (step !== "finalFlush" && !cancelling) {
          return advanceWizardStep(state);
        }
      }
      return state;
    }
  }
}
