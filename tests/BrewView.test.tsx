import { describe, expect, test } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { BrewView } from "../src/views/BrewView.tsx";
import type { MachineSnapshot, MachineState } from "../src/api/types.ts";
import { fakeGateway, fakeSockets, queryWrapper } from "./support/gateway.ts";

const snapshot = (state: MachineState): MachineSnapshot => ({
  timestamp: "2026-11-30T10:00:00.000",
  state: { state, substate: "idle" },
  flow: 0, pressure: 0, targetFlow: 0, targetPressure: 0,
  mixTemperature: 92, groupTemperature: 92, targetMixTemperature: 92, targetGroupTemperature: 92,
  profileFrame: 0, steamTemperature: 140,
});

function renderBrew() {
  fakeGateway();
  fakeSockets();
  const Wrapper = queryWrapper();
  const props = {
    workflow: { profile: { title: "Sey Turbo" }, context: {}, rinseData: { duration: 5, targetTemperature: 90, flow: 6 } },
    weight: null, weightFlow: null, scaleConnected: false, elapsed: 0, trace: [],
    onPickProfiles: () => {}, onPickBeans: () => {},
  };
  const view = render(<BrewView snapshot={snapshot("idle")} {...props} />, { wrapper: Wrapper });
  const runs = (state: MachineState) => view.rerender(<BrewView snapshot={snapshot(state)} {...props} />);
  return { runs };
}

const pressed = (name: string) => screen.getByRole("button", { name }).getAttribute("aria-pressed");

describe("BrewView pane after a group-head run", () => {
  test("returns to Espresso after a flush started at the group head", () => {
    const { runs } = renderBrew();
    expect(pressed("Espresso")).toBe("true");
    runs("flush");
    runs("idle");
    expect(pressed("Espresso")).toBe("true");
    expect(pressed("Flush")).toBe("false");
  });

  test("keeps the pane the user chose, even when another mode ran", () => {
    const { runs } = renderBrew();
    fireEvent.click(screen.getByRole("button", { name: "Steam" }));
    runs("hotWater");
    runs("idle");
    expect(pressed("Steam")).toBe("true");
  });
});
