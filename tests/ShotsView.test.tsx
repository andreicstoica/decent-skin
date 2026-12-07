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
        shot("onyx", "Worka", "Onyx", 8),
      ],
      total: 4,
    },
  }));
  render(<ShotsView />, { wrapper: queryWrapper() });
  return gw;
}

const listed = () =>
  screen.getAllByRole("button")
    .filter((button) => button.dataset.shotId)
    .map((button) => button.dataset.shotId);

const pressed = (name: string) =>
  screen.getByRole("button", { name }).getAttribute("aria-pressed") === "true";

describe("Shots list filters", () => {
  test("shows every shot when no roaster is selected", async () => {
    const gw = renderShots();
    expect(await screen.findByRole("button", { name: "Sey" })).toBeTruthy();
    expect(listed()).toEqual(["high", "low", "gesha", "onyx"]);
    expect(screen.queryByRole("button", { name: "All" })).toBeNull();
    expect(screen.queryByRole("button", { name: "All beans" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Rated 8+" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Filter by bean" })).toBeNull();
    expect(pressed("September")).toBe(false);
    expect(pressed("Sey")).toBe(false);
    expect(pressed("Onyx")).toBe(false);
    expect(gw.calls.some((call) => call.includes("minEnjoyment"))).toBe(false);
    expect(gw.calls.some((call) => call.startsWith("GET /shots?limit=100&offset=0"))).toBe(true);
  });

  test("a pressed roaster or bean toggles off and returns to every matching shot", async () => {
    renderShots();
    await screen.findByRole("button", { name: "Sey" });
    fireEvent.click(screen.getByRole("button", { name: "Sey" }));
    expect(listed()).toEqual(["low", "gesha"]);
    expect(pressed("Sey")).toBe(true);
    expect(pressed("Worka")).toBe(false);
    expect(pressed("Gesha")).toBe(false);
    expect(screen.queryByRole("button", { name: "All beans" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Gesha" }));
    expect(listed()).toEqual(["gesha"]);
    expect(pressed("Gesha")).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Gesha" }));
    expect(listed()).toEqual(["low", "gesha"]);
    expect(pressed("Gesha")).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Sey" }));
    expect(listed()).toEqual(["high", "low", "gesha", "onyx"]);
    expect(pressed("Sey")).toBe(false);
    expect(screen.queryByRole("group", { name: "Filter by bean" })).toBeNull();
  });

  test("a different roaster keeps a bean only when that roaster has it", async () => {
    renderShots();
    await screen.findByRole("button", { name: "Sey" });
    fireEvent.click(screen.getByRole("button", { name: "Sey" }));
    fireEvent.click(screen.getByRole("button", { name: "Worka" }));
    expect(listed()).toEqual(["low"]);

    fireEvent.click(screen.getByRole("button", { name: "Onyx" }));
    expect(pressed("Onyx")).toBe(true);
    expect(pressed("Worka")).toBe(true);
    expect(screen.queryByRole("button", { name: "Gesha" })).toBeNull();
    expect(listed()).toEqual(["onyx"]);

    fireEvent.click(screen.getByRole("button", { name: "September" }));
    expect(pressed("September")).toBe(true);
    expect(pressed("Neon Sorbet")).toBe(false);
    expect(screen.queryByRole("button", { name: "Worka" })).toBeNull();
    expect(listed()).toEqual(["high"]);
  });
});
