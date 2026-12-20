import { describe, expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import { BackButton } from "../src/components/ui/BackButton.tsx";
import { ShotDetailView } from "../src/views/ShotDetailView.tsx";
import { fakeGateway, queryWrapper } from "./support/gateway.ts";

describe("BackButton", () => {
  test("centers a chevron with the label instead of a text arrow", () => {
    render(<BackButton>All Shots</BackButton>);
    const button = screen.getByRole("button", { name: "All Shots" });
    expect(button.className).toContain("back");
    expect(button.querySelector("svg")).toBeTruthy();
    expect(button.textContent).not.toContain("‹");
  });

  test("the shot detail back link uses it", async () => {
    const gw = fakeGateway();
    gw.on("GET /shots/shot-1", () => ({
      json: {
        id: "shot-1",
        timestamp: "2026-11-28T15:04:00.000Z",
        workflow: { context: { coffeeName: "Neon Sorbet" } },
        annotations: {},
      },
    }));
    gw.on("GET /beans?includeArchived=false", () => ({ json: [] }));
    gw.on("GET /bean-batches?includeArchived=false", () => ({ json: [] }));
    gw.on("GET /store/decent-skin?full=1", () => ({ json: {} }));
    render(<ShotDetailView id="shot-1" onBack={() => {}} />, { wrapper: queryWrapper() });
    const button = await screen.findByRole("button", { name: "All Shots" });
    expect(button.querySelector("svg")).toBeTruthy();
    expect(button.textContent).not.toContain("‹");
  });
});
