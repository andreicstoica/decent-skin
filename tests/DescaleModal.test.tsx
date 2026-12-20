import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DescaleModal } from "../src/components/DescaleModal.tsx";
import { fakeGateway, queryWrapper } from "./support/gateway.ts";

describe("DescaleModal", () => {
  test("guides through mix, catch bowl, start descale, and rinse", async () => {
    const gw = fakeGateway();
    let lastStateCommand = "";
    gw.on("PUT /machine/state/descaling", () => {
      lastStateCommand = "descaling";
      return { json: {} };
    });
    gw.on("PUT /machine/state/flush", () => {
      lastStateCommand = "flush";
      return { json: {} };
    });

    const onClose = vi.fn();
    render(<DescaleModal state="idle" onClose={onClose} />, { wrapper: queryWrapper() });

    expect(screen.getByRole("heading", { name: "Mix descaler" })).toBeTruthy();
    expect(screen.getByRole("img", { name: /1 liter/i })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("heading", { name: "Place a catch bowl" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Start descale" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Descaling" })).toBeTruthy());
    expect(lastStateCommand).toBe("descaling");

    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.getByRole("heading", { name: "Rinse tank and flush" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Flush group" }));
    await waitFor(() => expect(lastStateCommand).toBe("flush"));

    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.getByRole("heading", { name: "Descale complete" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Finish" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
