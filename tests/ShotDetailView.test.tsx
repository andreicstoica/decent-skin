import { describe, expect, test } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ShotDetailView } from "../src/views/ShotDetailView.tsx";
import type { ShotDetail } from "../src/api/useShots.ts";
import { fakeGateway, queryWrapper } from "./support/gateway.ts";

const baseShot: ShotDetail = {
  id: "shot-1",
  timestamp: "2026-11-28T15:04:00.000Z",
  workflow: { profile: { title: "Sey Turbo" }, context: { coffeeName: "Neon Sorbet", coffeeRoaster: "September" } },
  annotations: {},
};

function renderDetail(shot: ShotDetail = baseShot) {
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

  test("adds taste chips to an unrated shot and clears back to clean when untoggled", async () => {
    const gw = renderDetail();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Neon Sorbet" })).toBeTruthy());

    expect(screen.getByRole("heading", { name: "Extraction" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Taste" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Measurements" })).toBeTruthy();

    for (const label of ["Flow looked", "Acidity", "Bitterness", "Body", "Clarity"]) {
      expect(screen.getByRole("group", { name: label })).toBeTruthy();
    }

    const flowGroup = screen.getByRole("group", { name: "Flow looked" });
    const acidityGroup = screen.getByRole("group", { name: "Acidity" });
    expect(flowGroup.compareDocumentPosition(acidityGroup) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const acidity = within(acidityGroup);
    fireEvent.click(acidity.getByRole("button", { name: "High" }));
    expect(screen.getByRole("button", { name: "Save rating" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Discard" })).toBeTruthy();

    fireEvent.click(acidity.getByRole("button", { name: "High" }));
    expect(screen.queryByRole("button", { name: "Save rating" })).toBeNull();

    fireEvent.click(acidity.getByRole("button", { name: "Right" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Clarity" })).getByRole("button", { name: "Clear" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Enjoyment" })).getByRole("button", { name: "8" }));
    fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "bright" } });

    let body: unknown;
    gw.on("PUT /shots/shot-1", (sent) => {
      body = sent;
      return { status: 204 };
    });
    fireEvent.click(screen.getByRole("button", { name: "Save rating" }));
    await waitFor(() =>
      expect(body).toEqual({
        annotations: {
          enjoyment: 8,
          espressoNotes: "bright",
          extras: { acidity: "Right", clarity: "Clear" },
        },
      }),
    );
  });

  test("clears a saved taste chip via null while preserving sync and unknown extras", async () => {
    const gw = renderDetail({
      ...baseShot,
      annotations: {
        extras: { acidity: "High", visualizerId: "vis-1", customNote: "floral" },
      },
    });
    await waitFor(() => expect(screen.getByRole("heading", { name: "Neon Sorbet" })).toBeTruthy());

    expect(screen.getByText("floral")).toBeTruthy();
    const acidity = within(screen.getByRole("group", { name: "Acidity" }));
    const high = acidity.getByRole("button", { name: "High" });
    expect(high.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(high);
    expect(high.getAttribute("aria-pressed")).toBe("false");

    let body: unknown;
    gw.on("PUT /shots/shot-1", (sent) => {
      body = sent;
      return { status: 204 };
    });
    fireEvent.click(screen.getByRole("button", { name: "Save rating" }));
    await waitFor(() =>
      expect(body).toEqual({
        annotations: {
          extras: { acidity: null, visualizerId: "vis-1", customNote: "floral" },
        },
      }),
    );
  });
});
