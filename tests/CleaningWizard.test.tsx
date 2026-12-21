import { describe, expect, test } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { CleaningWizard } from "../src/components/CleaningWizard.tsx";
import { fakeGateway, queryWrapper } from "./support/gateway.ts";

function renderWizard() {
  const gw = fakeGateway();
  const espresso = { title: "Sey Turbo", beverage_type: "espresso" };
  gw.on("GET /profiles", () => ({
    json: [{ id: "ff", visibility: "hidden", profile: { title: "Cleaning/Forward Flush x5", beverage_type: "cleaning" } }],
  }));
  gw.on("GET /workflow", () => ({ json: { profile: espresso } }));
  gw.on("PUT /workflow", (body) => ({ json: body }));
  gw.on("POST /machine/profile", () => ({ json: {} }));
  gw.on("GET /store/decent-skin?full=1", () => ({ json: {} }));
  gw.on("POST /store/decent-skin/cleaning-restore", () => ({ json: {} }));
  render(<CleaningWizard state="idle" onClose={() => {}} />, { wrapper: queryWrapper() });
  return gw;
}

describe("CleaningWizard dump step", () => {
  test("one button confirms the dump, then becomes Next", async () => {
    renderWizard();
    fireEvent.click(screen.getByRole("button", { name: /Full clean/ }));
    fireEvent.click(screen.getByRole("button", { name: "Load cleaning profile" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Cycle 1 of 2" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));

    expect(screen.getByRole("heading", { name: "Dump and rinse" })).toBeTruthy();
    const confirm = screen.getByRole("button", { name: "I dumped and rinsed it" });
    expect(confirm.className).toContain("btn--quiet");
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
    expect(document.querySelectorAll(".clean__actions button")).toHaveLength(1);

    fireEvent.click(confirm);
    const next = screen.getByRole("button", { name: "Next" });
    expect(next.className).not.toContain("btn--quiet");
    expect((next as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByRole("button", { name: "I dumped and rinsed it" })).toBeNull();
    expect(document.querySelectorAll(".clean__actions button")).toHaveLength(1);

    fireEvent.click(next);
    expect(screen.getByRole("heading", { name: "Flush" })).toBeTruthy();
  });
});
