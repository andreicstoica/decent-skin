import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import App from "../src/App.tsx";
import { BeansView } from "../src/views/BeansView.tsx";
import { fakeGateway, fakeSockets, queryWrapper } from "./support/gateway.ts";

beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

function routeBasicGateway(gw: ReturnType<typeof fakeGateway>) {
  gw.on("GET /beans?includeArchived=false", () => ({
    json: [
      { id: "b1", roaster: "September", name: "Neon Sorbet", producer: "Worka Co-op", country: "Ethiopia" },
      { id: "b2", roaster: "La Cabra", name: "El Vergel", producer: "Bayter Family", country: "Colombia" },
    ],
  }));
  gw.on("GET /bean-batches?includeArchived=false", () => ({
    json: [
      { id: "batch-1", beanId: "b1", weightRemaining: 180 },
      { id: "batch-2", beanId: "b2", weightRemaining: 250 },
    ],
  }));
  gw.on("GET /shots?limit=100&offset=0", () => ({ json: { items: [], total: 0 } }));
  gw.on("GET /workflow", () => ({ json: { id: "wf", profile: { title: "Default", steps: [] }, context: {} } }));
}

describe("BeansView producer search & deep link", () => {
  test("searches beans by producer and calls onAddClosed when deep-linked add modal closes", async () => {
    const gw = fakeGateway();
    routeBasicGateway(gw);

    const onAddClosed = vi.fn();
    render(<BeansView initialAdd onAddClosed={onAddClosed} />, { wrapper: queryWrapper() });

    expect(await screen.findByRole("dialog", { name: "Add bag" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onAddClosed).toHaveBeenCalledOnce();

    const search = await screen.findByLabelText("Search bags");
    fireEvent.change(search, { target: { value: "Bayter" } });
    expect(screen.getByText("El Vergel")).toBeTruthy();
    expect(screen.queryByText("Neon Sorbet")).toBeNull();
  });

  test("App keeps ?tab=beans&add=1 until Add bag closes or user switches tabs", async () => {
    const gw = fakeGateway();
    routeBasicGateway(gw);
    fakeSockets();

    window.history.replaceState(null, "", "/?tab=beans&add=1");
    const { unmount } = render(<App />, { wrapper: queryWrapper() });

    expect(await screen.findByRole("dialog", { name: "Add bag" })).toBeTruthy();
    expect(window.location.search).toBe("?tab=beans&add=1");

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(window.location.search).toBe(""));
    unmount();

    // Also clears search string when navigating away to another tab.
    window.history.replaceState(null, "", "/?tab=beans&add=1");
    render(<App />, { wrapper: queryWrapper() });
    expect(await screen.findByRole("dialog", { name: "Add bag" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Brew" }));
    await waitFor(() => expect(window.location.search).toBe(""));
  });
});
