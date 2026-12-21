import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { ProgressBar } from "../src/components/ui/ProgressBar";

test("renders accessible progressbar with clamped fraction, tone, and optional marker", () => {
  const { container, rerender } = render(
    <ProgressBar label="Shots since clean" value="32 / 50" fraction={32 / 50} />,
  );
  const bar = screen.getByRole("progressbar", { name: "Shots since clean" });
  expect(bar.getAttribute("aria-valuenow")).toBe("64");
  expect(bar.getAttribute("aria-valuetext")).toBe("32 / 50");
  expect(container.querySelector(".progress__mark")).toBeNull();

  rerender(
    <ProgressBar label="13% full" value="9 / 70 mm" fraction={9 / 70} marker={5 / 70} tone="low" />,
  );
  expect(bar.className).toContain("progress--low");
  expect(container.querySelector(".progress__mark")).toBeTruthy();

  rerender(<ProgressBar label="Over" value="60 / 50" fraction={1.4} tone="urgent" />);
  expect(bar.getAttribute("aria-valuenow")).toBe("100");
  expect(bar.className).toContain("progress--urgent");
});
