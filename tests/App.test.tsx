import { expect, test, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import App from "../src/App.tsx";
import { fakeGateway, fakeSockets, queryWrapper } from "./support/gateway.ts";

const measurement = (seconds: number, substate: string) => ({
  machine: { timestamp: new Date(Date.UTC(2026, 10, 29, 10, 0, seconds)).toISOString(), state: { substate } },
});

test("a shot that finishes while another is being rated starts with a blank rating", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  const gateway = fakeGateway();
  const writes: { id: string; body: unknown }[] = [];
  for (const id of ["shot-a", "shot-b"]) {
    gateway.on(`GET /shots/${id}`, () => ({ json: { id, measurements: [measurement(0, "preinfusion"), measurement(28, "pouring")] } }));
    gateway.on(`PUT /shots/${id}`, (body) => {
      writes.push({ id, body });
      return { json: {} };
    });
  }
  const sockets = fakeSockets();
  const finish = (shotId: string) => act(async () => {
    sockets.push("/machine/shotState", { event: "state", state: "finished", shotId, scaleConnected: true, scaleLost: false, machineHasAutonomousSAW: false, timestamp: "" });
  });
  render(<App />, { wrapper: queryWrapper() });

  await finish("shot-a");
  fireEvent.change(await screen.findByLabelText("Notes"), { target: { value: "Notes for A" } });
  fireEvent.click(screen.getByRole("button", { name: "8" }));
  expect(screen.getByRole("button", { name: "8" }).getAttribute("aria-pressed")).toBe("true");
  await finish("shot-b");

  await vi.waitFor(() => expect(screen.getByLabelText<HTMLTextAreaElement>("Notes").value).toBe(""));
  expect(screen.getByRole("button", { name: "8" }).getAttribute("aria-pressed")).toBe("false");
  expect(screen.getByRole("button", { name: "Skip" })).toBeTruthy();

  fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "Notes for B" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await vi.waitFor(() => expect(writes).toEqual([{ id: "shot-b", body: { annotations: { espressoNotes: "Notes for B" } } }]));
});
