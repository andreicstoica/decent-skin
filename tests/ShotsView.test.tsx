import { describe, expect, test } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ShotsView } from "../src/views/ShotsView.tsx";
import { fakeGateway, queryWrapper } from "./support/gateway.ts";

const shot = (id: string, name: string, roaster: string, enjoyment: number) => ({
  id,
  timestamp: "2026-12-06T15:04:00.000Z",
  stopReason: "targetWeight",
  workflow: {
    profile: { title: "Sey Turbo" },
    context: { coffeeName: name, coffeeRoaster: roaster, grinderSetting: "12", targetDoseWeight: 18, targetYield: 36 },
  },
  annotations: { enjoyment },
});

function renderShots() {
  const gw = fakeGateway();
  gw.on("GET /beans?includeArchived=false", () => ({ json: [] }));
  gw.on("GET /bean-batches?includeArchived=false", () => ({ json: [] }));
  gw.on("GET /shots?limit=100&offset=0", () => ({
    json: {
      items: [
        shot("high", "Neon Sorbet", "September", 9),
        shot("low", "Worka", "Sey", 6),
        shot("gesha", "Gesha", "Sey", 7),
      ],
      total: 3,
    },
  }));
  render(<ShotsView />, { wrapper: queryWrapper() });
  return gw;
}

// The row's accessible name keeps the JSX whitespace, so match the coffee
// plus the rating rather than a single flattened line.
const shotRow = (coffee: string) =>
  screen.queryByRole("button", { name: (name) => name.includes(coffee) && name.includes("/10") });

describe("Shots list filters", () => {
  test("shows every shot, including ones rated under 8, and has no rating filter", async () => {
    const gw = renderShots();
    expect(await screen.findByRole("button", { name: (name) => name.includes("Worka") && name.includes("6/10") })).toBeTruthy();
    expect(shotRow("Neon Sorbet")).toBeTruthy();
    expect(shotRow("Gesha")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Rated 8+" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Filter by rating" })).toBeNull();
    expect(screen.getByRole("group", { name: "Filter by roaster" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "All" }).getAttribute("aria-pressed")).toBe("true");
    expect(gw.calls.some((call) => call.includes("minEnjoyment"))).toBe(false);
    expect(gw.calls.some((call) => call.startsWith("GET /shots?limit=100&offset=0"))).toBe(true);
  });

  test("a roaster narrows the list, and All shows every shot again", async () => {
    renderShots();
    await screen.findByRole("button", { name: (name) => name.includes("Worka") && name.includes("6/10") });
    fireEvent.click(screen.getByRole("button", { name: "Sey" }));
    expect(shotRow("Neon Sorbet")).toBeNull();
    expect(shotRow("Worka")).toBeTruthy();
    expect(shotRow("Gesha")).toBeTruthy();
    expect(screen.getByRole("button", { name: "All beans" }).getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Gesha" }));
    expect(shotRow("Worka")).toBeNull();
    expect(shotRow("Gesha")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(shotRow("Neon Sorbet")).toBeTruthy();
    expect(shotRow("Worka")).toBeTruthy();
    expect(shotRow("Gesha")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "All beans" })).toBeNull();
  });
});
