import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { DecaidUpdates, CubbyUpdates } from "../src/views/SettingsView";
import { fakeGateway, fakeSockets, queryWrapper } from "./support/gateway";

const available = { phase: "available", currentVersion: "0.9.3", latestVersion: "0.9.4", installable: true };

test("app commands are explicit and permission refusals stay in the app update row", async () => {
  const gw = fakeGateway(); const ws = fakeSockets();
  gw.on("GET /update", () => ({ json: available }));
  render(<DecaidUpdates />, { wrapper: queryWrapper() });
  const row = within(screen.getByRole("group", { name: "Decaid app" }));
  const install = await row.findByRole("button", { name: "Install update" });
  expect(ws.sent).toEqual([]);
  install.focus();
  fireEvent.click(install);
  fireEvent.click(install);
  expect(document.activeElement).toBe(install);
  expect(ws.sent).toEqual([{ path: "/ws/v1/update", frame: { command: "install" } }]);
  expect(install.getAttribute("aria-disabled")).toBe("true");
  act(() => ws.push("/update", { error: "Installation requires approval on the Android device", reason: "local_approval_required" }));
  await row.findByText(/Allow Decaid to install apps/);
  expect(install.getAttribute("aria-disabled")).toBe("false");
  expect(ws.sent).toHaveLength(1);
  fireEvent.click(install);
  expect(ws.sent).toHaveLength(2);
  act(() => ws.push("/update", { phase: "downloading", progress: 0.5 }));
  await row.findByText("Downloading · 50%");
  expect(row.queryByText(/Allow Decaid/)).toBeNull();
});

test("check refusals retain their release link and do not trigger installation", async () => {
  const gw = fakeGateway(); const ws = fakeSockets();
  gw.on("GET /update", () => ({ json: { phase: "idle", installable: false } }));
  render(<DecaidUpdates />, { wrapper: queryWrapper() });
  const button = screen.getByRole("button", { name: "Check for updates" }) as HTMLButtonElement;
  await waitFor(() => expect(button.getAttribute("aria-disabled")).toBe("false"));
  fireEvent.click(button);
  act(() => ws.push("/update", { error: "Updates are managed by the App Store.", url: "https://example.com/releases" }));
  await screen.findByText("Updates are managed by the App Store.");
  expect(screen.getByRole("link", { name: "View release" }).getAttribute("href")).toBe("https://example.com/releases");
  expect(ws.sent).toHaveLength(1);
  expect(screen.queryByRole("button", { name: "Install update" })).toBeNull();
});

test("skin results stay inside the skin action and old results clear on retry", async () => {
  const gw = fakeGateway(); fakeSockets();
  gw.on("GET /webui/skins", () => ({ json: [] }));
  gw.on("POST /webui/skins/update", () => ({ json: { results: [{ item: "decent-skin", status: "failed", error: "A long update error about the release source." }] } }));
  render(<CubbyUpdates />, { wrapper: queryWrapper() });
  const row = within(screen.getByRole("group", { name: "Skin updates" }));
  fireEvent.click(row.getByRole("button", { name: "Check for updates" }));
  await row.findByText(/A long update error/);
  expect(row.getByRole("status").textContent).toContain("Cubby:");
  gw.on("POST /webui/skins/update", () => ({ json: { results: [{ item: "decent-skin", status: "alreadyCurrent" }] } }));
  fireEvent.click(row.getByRole("button", { name: "Check for updates" }));
  await row.findByText("Cubby is up to date.");
  expect(row.queryByText(/A long update error/)).toBeNull();
});
