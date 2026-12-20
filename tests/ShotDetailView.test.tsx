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
  const detail = <ShotDetailView id="shot-1" onBack={() => {}} />;
  const { rerender } = render(detail, { wrapper: queryWrapper() });
  return { gw, revisit: () => { rerender(<div />); rerender(detail); } };
}

describe("Shot detail rating actions", () => {
  test("groups editable measurements with their units and discards changes", async () => {
    renderDetail();
    await screen.findByRole("region", { name: "Measurements" });
    expect(screen.queryByRole("spinbutton")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Edit Dose in g/ }));
    const dose = screen.getByRole("spinbutton", { name: "Dose in g" });
    expect(screen.getByRole("button", { name: /Edit Yield out g/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Edit TDS %/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Edit Extraction yield %/ })).toBeTruthy();
    fireEvent.change(dose, { target: { value: "18.5" } });
    fireEvent.blur(dose);
    expect(screen.getByText((_, el) => el?.classList.contains("fact__v") === true && el.textContent === "18.5 g")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.getByRole("button", { name: "Edit Dose in g, unset" })).toBeTruthy();
  });

  test("expands the enjoyment scale on request and retains a zero rating", async () => {
    renderDetail();
    fireEvent.click(await screen.findByRole("button", { name: "Rate shot" }));
    fireEvent.click(screen.getByRole("button", { name: "0" }));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("group", { name: "Enjoyment" })).toBeNull();
    expect(screen.getByRole("button", { name: "0 / 10" })).toBeTruthy();
  });

  test("restores an unsaved shot after navigating away, until discarded", async () => {
    const { revisit } = renderDetail();
    fireEvent.change(await screen.findByLabelText("Notes"), { target: { value: "Apricot" } });
    revisit();
    expect(await screen.findByLabelText("Notes")).toHaveProperty("value", "Apricot");
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    revisit();
    expect(await screen.findByLabelText("Notes")).toHaveProperty("value", "");
  });

  test("hides Save rating until the draft changes, and keeps Discard separate", async () => {
    const { gw } = renderDetail();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Neon Sorbet" })).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Save rating" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Discard" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    expect(screen.getByRole("menuitem", { name: "Change bean" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));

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
    const { gw } = renderDetail();
    await waitFor(() => expect(screen.getByRole("heading", { name: "Neon Sorbet" })).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit shot rating" }));
    const dialog = within(screen.getByRole("dialog", { name: "Edit shot rating" }));
    expect(dialog.getByRole("heading", { name: "Extraction" })).toBeTruthy();
    expect(dialog.getByRole("heading", { name: "Taste" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Measurements" })).toBeTruthy();

    for (const label of ["Flow looked", "Acidity", "Bitterness", "Body", "Clarity"]) {
      expect(dialog.getByRole("group", { name: label })).toBeTruthy();
    }

    const flowGroup = dialog.getByRole("group", { name: "Flow looked" });
    const acidityGroup = dialog.getByRole("group", { name: "Acidity" });
    expect(flowGroup.compareDocumentPosition(acidityGroup) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const acidity = within(acidityGroup);
    fireEvent.click(acidity.getByRole("button", { name: "High" }));
    expect(dialog.getByRole("button", { name: "Save rating" })).toBeTruthy();
    expect(dialog.getByRole("button", { name: "Discard" })).toBeTruthy();

    fireEvent.click(acidity.getByRole("button", { name: "High" }));
    expect(dialog.queryByRole("button", { name: "Save rating" })).toBeNull();

    fireEvent.click(acidity.getByRole("button", { name: "Right" }));
    fireEvent.click(within(dialog.getByRole("group", { name: "Clarity" })).getByRole("button", { name: "Clear" }));
    fireEvent.click(within(dialog.getByRole("group", { name: "Enjoyment" })).getByRole("button", { name: "8" }));
    fireEvent.change(dialog.getByLabelText("Notes"), { target: { value: "bright" } });

    let body: unknown;
    gw.on("PUT /shots/shot-1", (sent) => {
      body = sent;
      return { status: 204 };
    });
    fireEvent.click(dialog.getByRole("button", { name: "Save rating" }));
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
    const { gw } = renderDetail({
      ...baseShot,
      annotations: {
        extras: { acidity: "High", visualizerId: "vis-1", customNote: "floral" },
      },
    });
    await waitFor(() => expect(screen.getByRole("heading", { name: "Neon Sorbet" })).toBeTruthy());

    expect(screen.getByText("floral")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "More actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit shot rating" }));
    const dialog = within(screen.getByRole("dialog", { name: "Edit shot rating" }));
    const acidity = within(dialog.getByRole("group", { name: "Acidity" }));
    const high = acidity.getByRole("button", { name: "High" });
    expect(high.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(high);
    expect(high.getAttribute("aria-pressed")).toBe("false");

    let body: unknown;
    gw.on("PUT /shots/shot-1", (sent) => {
      body = sent;
      return { status: 204 };
    });
    fireEvent.click(dialog.getByRole("button", { name: "Save rating" }));
    await waitFor(() =>
      expect(body).toEqual({
        annotations: {
          extras: { acidity: null, visualizerId: "vis-1", customNote: "floral" },
        },
      }),
    );
  });
});
