import { describe, expect, test } from "vitest";
import {
  DESCALE_STEPS,
  initialDescaleWizardState,
  reduceDescaleWizard,
} from "../src/api/descaleMachine";

describe("descaleMachine", () => {
  test("walks through mix -> position -> running -> rinse -> done", () => {
    let s = initialDescaleWizardState();
    expect(s.phase).toBe("step");
    expect(s.phase === "step" && DESCALE_STEPS[s.stepIndex]).toBe("mix");

    s = reduceDescaleWizard(s, { type: "advance" });
    expect(s.phase === "step" && DESCALE_STEPS[s.stepIndex]).toBe("position");

    s = reduceDescaleWizard(s, { type: "advance" });
    expect(s.phase === "step" && DESCALE_STEPS[s.stepIndex]).toBe("running");

    // Machine enters descaling, then returns to idle -> auto-advances to rinse
    s = reduceDescaleWizard(s, { type: "machine-state", machineState: "descaling" });
    s = reduceDescaleWizard(s, { type: "machine-state", machineState: "idle" });
    expect(s.phase).toBe("step");
    if (s.phase === "step") expect(DESCALE_STEPS[s.stepIndex]).toBe("rinse");

    // Rinse flush completes -> stays on rinse so user can flush again or tap Done
    s = reduceDescaleWizard(s, { type: "machine-state", machineState: "flush" });
    s = reduceDescaleWizard(s, { type: "machine-state", machineState: "idle" });
    expect(s.phase).toBe("step");
    if (s.phase === "step") {
      expect(DESCALE_STEPS[s.stepIndex]).toBe("rinse");
      expect(s.stepState).toEqual({ kind: "run", ran: true, stoppedEarly: false });
    }

    s = reduceDescaleWizard(s, { type: "advance" });
    expect(s.phase).toBe("done");
  });

  test("stopping early does not auto-advance from running", () => {
    let s = initialDescaleWizardState();
    s = reduceDescaleWizard(s, { type: "advance" });
    s = reduceDescaleWizard(s, { type: "advance" });
    s = reduceDescaleWizard(s, { type: "machine-state", machineState: "descaling" });
    s = reduceDescaleWizard(s, { type: "stop-early" });
    s = reduceDescaleWizard(s, { type: "machine-state", machineState: "descaling" });
    s = reduceDescaleWizard(s, { type: "machine-state", machineState: "idle" });

    expect(s.phase).toBe("step");
    if (s.phase === "step") {
      expect(DESCALE_STEPS[s.stepIndex]).toBe("running");
      expect(s.stepState).toEqual({ kind: "run", ran: false, stoppedEarly: false });
    }
  });
});
