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
    const { rerender } = render(<DescaleModal state="idle" onClose={onClose} />, { wrapper: queryWrapper() });

    expect(screen.getByRole("heading", { name: "Mix descaler" })).toBeTruthy();
    expect(screen.getByRole("img", { name: /1 liter/i })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByRole("heading", { name: "Place a catch bowl" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Start descale" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Descaling" })).toBeTruthy());
    expect(lastStateCommand).toBe("descaling");

    rerender(<DescaleModal state="descaling" onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    rerender(<DescaleModal state="idle" onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Keep going" }));
    expect(screen.getByRole("heading", { name: "Rinse tank and flush" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Flush group" }));
    await waitFor(() => expect(lastStateCommand).toBe("flush"));

    rerender(<DescaleModal state="flush" onClose={onClose} />);
    expect(screen.queryByRole("button", { name: "Done flushing" })).toBeNull();
    rerender(<DescaleModal state="idle" onClose={onClose} />);
    fireEvent.click(await screen.findByRole("button", { name: "Done flushing" }));
    expect(screen.getByRole("heading", { name: "Descale complete" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Finish" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("accepts early telemetry and blocks advancement during a pending rinse", async () => {
    const request = vi.fn<typeof fetch>();
    globalThis.fetch = request;
    let release!: (response: Response) => void;
    request.mockImplementation(() => new Promise((resolve) => { release = resolve; }));
    const modal = (state: "idle" | "descaling") => <DescaleModal state={state} onClose={() => {}} />;
    const { rerender } = render(modal("idle"), { wrapper: queryWrapper() });
    fireEvent.click(screen.getByText("Next"));
    fireEvent.click(screen.getByText("Start descale"));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    rerender(modal("descaling"));
    release(new Response(null, { status: 204 }));
    await screen.findByRole("heading", { name: "Descaling" });
    rerender(modal("idle"));
    fireEvent.click(await screen.findByText("Flush group"));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    expect(screen.queryByText("Skip")).toBeNull();
    expect(screen.queryByText("Done flushing")).toBeNull();
    release(new Response(null, { status: 204 }));
    await screen.findByText("Skip");
  });
});
