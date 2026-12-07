import { describe, expect, test } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ShotDetailView } from "../src/views/ShotDetailView.tsx";
import { fakeGateway, queryWrapper } from "./support/gateway.ts";

const shot = {
  id: "shot-1",
  timestamp: "2026-11-28T15:04:00.000Z",
  workflow: { profile: { title: "Sey Turbo" }, context: { coffeeName: "Neon Sorbet", coffeeRoaster: "September" } },
  annotations: {},
};

function renderDetail() {
  const gw = fakeGateway();
  gw.on("GET /shots/shot-1", () => ({ json: shot }));
  gw.on("GET /beans?includeArchived=false", () => ({ json: [] }));
  gw.on("GET /bean-batches?includeArchived=false", () => ({ json: [] }));
  gw.on("GET /store/decent-skin?full=1", () => ({ json: {} }));
  render(<ShotDetailView id="shot-1" onBack={() => {}} />, { wrapper: queryWrapper() });
  return gw;
}

describe("Shot detail rating actions", () => {
  test("hides Save rating until the draft changes, and keeps Discard separate", async () => {
    const gw = renderDetail();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Neon Sorbet" })).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Save rating" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Discard" })).toBeNull();
    expect(screen.getByRole("button", { name: "Change bean" })).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "juicy" } });
    const save = screen.getByRole("button", { name: "Save rating" });
    expect((save as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByRole("button", { name: "Discard" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.getByLabelText("Notes")).toHaveProperty("value", "");
    expect(screen.queryByRole("button", { name: "Save rating" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Discard" })).toBeNull();

    fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "juicy" } });
    let body: unknown;
    gw.on("PUT /shots/shot-1", (sent) => {
      body = sent;
      return { status: 204 };
    });
    fireEvent.click(screen.getByRole("button", { name: "Save rating" }));
    await waitFor(() => expect(body).toEqual({ annotations: { espressoNotes: "juicy" } }));
  });
});
