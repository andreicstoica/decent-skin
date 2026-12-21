import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { BeanPickerPopover } from "../src/components/BeanPickerPopover";
import { fakeGateway, queryWrapper } from "./support/gateway";

function openPicker() {
  const gw = fakeGateway();
  gw.on("GET /beans?includeArchived=false", () => ({ json: [
    { id: "a", name: "Blend", roaster: "North" },
    { id: "b", name: "Blend", roaster: "South" },
  ] }));
  return gw;
}

function showMenu() {
  render(<BeanPickerPopover coffeeName="Blend" beanMeta="" activeBatchId="1" onPickBeans={() => {}} />,
    { wrapper: queryWrapper() });
  fireEvent.click(screen.getByRole("button", { name: "Blend" }));
}

test("failed roast lookup cannot create a new batch", async () => {
  const gw = openPicker();
  gw.on("GET /bean-batches?includeArchived=false", () => ({ status: 500 }));
  showMenu();
  const row = await screen.findByRole("menuitem", { name: /North/ });
  expect(row.hasAttribute("disabled")).toBe(true);
  expect(row.textContent).toContain("Roasts unavailable");
});

test("batch identity takes precedence over a duplicate coffee name", async () => {
  const gw = openPicker();
  gw.on("GET /bean-batches?includeArchived=false", () => ({ json: [
    { id: "1", beanId: "a" }, { id: "2", beanId: "b" },
  ] }));
  showMenu();
  expect((await screen.findByRole("menuitem", { name: /North/ })).textContent).toContain("In use");
  expect(screen.getByRole("menuitem", { name: /South/ }).textContent).not.toContain("In use");
});
