import { describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RateShotView } from "../src/views/RateShotView.tsx";
import { fakeGateway, queryWrapper } from "./support/gateway.ts";

function renderRate(onDone = () => {}) {
  const gw = fakeGateway();
  gw.on("GET /shots/shot-1", () => ({
    json: {
      id: "shot-1",
      timestamp: "2026-11-28T15:04:00.000Z",
      workflow: { context: { coffeeName: "Neon Sorbet", grinderSetting: "12" } },
    },
  }));
  render(<RateShotView id="shot-1" onDone={onDone} />, { wrapper: queryWrapper() });
  return gw;
}

const action = () => screen.getByRole("button", { name: /^(Skip|Save|Saving…)$/ });

describe("RateShotView bottom action", () => {
  test("is one full-width Skip until any feedback is entered", () => {
    renderRate();
    const skip = action();
    expect(skip.textContent).toBe("Skip");
    expect(skip.className).toContain("btn--quiet");
    expect(skip.className).toContain("rate__btn");
    expect((skip as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  test("becomes Save when a taste chip or enjoyment is chosen, and Skip again when cleared", () => {
    renderRate();
    fireEvent.click(screen.getByRole("button", { name: "Choked" }));
    const saved = action();
    expect(saved.textContent).toBe("Save");
    expect(saved.className).not.toContain("btn--quiet");

    fireEvent.click(screen.getByRole("button", { name: "Choked" }));
    expect(action().textContent).toBe("Skip");

    fireEvent.click(screen.getByRole("button", { name: "8" }));
    expect(action().textContent).toBe("Save");
    fireEvent.click(screen.getByRole("button", { name: "8" }));
    expect(action().textContent).toBe("Skip");
    expect(action().className).toContain("btn--quiet");
  });

  test("Skip leaves without writing, and Save writes the entered feedback", async () => {
    const onDone = vi.fn();
    const gw = renderRate(onDone);
    let body: unknown;
    gw.on("PUT /shots/shot-1", (sent) => {
      body = sent;
      return { status: 204 };
    });

    fireEvent.click(action());
    expect(onDone).toHaveBeenCalledOnce();
    expect(gw.calls.filter((call) => call.startsWith("PUT"))).toEqual([]);

    onDone.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    fireEvent.click(screen.getByRole("button", { name: "7" }));
    fireEvent.click(action());
    await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
    expect(body).toEqual({ annotations: { enjoyment: 7, extras: { clarity: "Clear" } } });
  });

  test("groups Flow looked under Extraction before Taste", () => {
    renderRate();
    const extraction = screen.getByRole("heading", { name: "Extraction" });
    const taste = screen.getByRole("heading", { name: "Taste" });
    const flow = screen.getByText("Flow looked");
    const acidity = screen.getByText("Acidity");
    expect(extraction.compareDocumentPosition(flow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(flow.compareDocumentPosition(taste) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(taste.compareDocumentPosition(acidity) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test("a failed save stays on Save so it can be tried again", async () => {
    const onDone = vi.fn();
    const gw = renderRate(onDone);
    gw.on("PUT /shots/shot-1", () => ({ status: 500 }));
    fireEvent.click(screen.getByRole("button", { name: "4" }));
    fireEvent.click(action());
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Could not save"));
    expect(onDone).not.toHaveBeenCalled();
    expect(action().textContent).toBe("Save");
    expect((action() as HTMLButtonElement).disabled).toBe(false);
  });
});
