import { fireEvent, render, screen, act } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { NumberSlider } from "../src/components/ui/NumberSlider";
import { STEAM_RANGE } from "../src/components/drinkControls";

const props = { label: "Flow mL/s", value: 1.5, range: STEAM_RANGE.flow };

test("drag previews immediately and sends only the final value on release", () => {
  const onCommit = vi.fn();
  render(<NumberSlider {...props} onCommit={onCommit} />);
  const slider = screen.getByRole("slider", { name: "Flow mL/s" });
  expect(slider.getAttribute("min")).toBe("0.4");
  expect(slider.getAttribute("max")).toBe("2.5");
  expect(slider.getAttribute("step")).toBe("0.1");
  fireEvent.pointerDown(slider);
  fireEvent.change(slider, { target: { value: "1.7" } });
  fireEvent.change(slider, { target: { value: "2.1" } });
  expect(screen.getByText("2.1")).toBeTruthy();
  expect(onCommit).not.toHaveBeenCalled();
  fireEvent.pointerUp(slider);
  fireEvent.blur(slider);
  expect(onCommit).toHaveBeenCalledTimes(1);
  expect(onCommit.mock.calls[0][0]).toBe(2.1);
  expect((slider as HTMLInputElement).disabled).toBe(true);
  // Disabling the focused input fires blur; the draft must hold until settled() so the thumb never bounces back.
  expect((slider as HTMLInputElement).value).toBe("2.1");
  act(() => onCommit.mock.calls[0][1]());
  expect((slider as HTMLInputElement).value).toBe("1.5");
});

test("a second finger cannot commit or cancel the first drag", () => {
  const onCommit = vi.fn();
  render(<NumberSlider {...props} onCommit={onCommit} />);
  const slider = screen.getByRole("slider");
  fireEvent.pointerDown(slider, { pointerId: 1 });
  fireEvent.change(slider, { target: { value: "1.9" } });
  fireEvent.pointerUp(slider, { pointerId: 2 });
  fireEvent.pointerCancel(slider, { pointerId: 2 });
  expect(onCommit).not.toHaveBeenCalled();
  fireEvent.pointerUp(slider, { pointerId: 1 });
  expect(onCommit).toHaveBeenCalledWith(1.9, expect.any(Function));
});

test("keyboard changes commit on key release and focus loss", () => {
  const onCommit = vi.fn((_value: number, settled: () => void) => settled());
  render(<NumberSlider {...props} onCommit={onCommit} />);
  const slider = screen.getByRole("slider");
  fireEvent.change(slider, { target: { value: "2.5" } });
  fireEvent.keyUp(slider, { key: "End" });
  expect(onCommit.mock.calls[0][0]).toBe(2.5);
  fireEvent.change(slider, { target: { value: "0.4" } });
  fireEvent.blur(slider);
  expect(onCommit.mock.calls[1][0]).toBe(0.4);
});

test("cancelled gestures and unchanged values never write", () => {
  const onCommit = vi.fn();
  render(<NumberSlider {...props} onCommit={onCommit} />);
  const slider = screen.getByRole("slider");
  fireEvent.pointerDown(slider);
  fireEvent.change(slider, { target: { value: "2.5" } });
  fireEvent.pointerCancel(slider);
  fireEvent.blur(slider);
  fireEvent.change(slider, { target: { value: "2.0" } });
  fireEvent.keyDown(slider, { key: "Escape" });
  fireEvent.blur(slider);
  fireEvent.change(slider, { target: { value: "1.5" } });
  fireEvent.pointerUp(slider);
  expect(onCommit).not.toHaveBeenCalled();
  expect((slider as HTMLInputElement).value).toBe("1.5");
});

test("disabled and unavailable settings cannot write; external values update", () => {
  const onCommit = vi.fn();
  const { rerender } = render(<NumberSlider {...props} disabled onCommit={onCommit} />);
  const slider = screen.getByRole("slider") as HTMLInputElement;
  expect(slider.disabled).toBe(true);
  fireEvent.change(slider, { target: { value: "2.5" } });
  fireEvent.pointerUp(slider);
  expect(onCommit).not.toHaveBeenCalled();
  rerender(<NumberSlider {...props} value={undefined} onCommit={onCommit} />);
  expect(slider.disabled).toBe(true);
  expect(screen.getByText("—")).toBeTruthy();
  rerender(<NumberSlider {...props} value={1.8} onCommit={onCommit} />);
  expect(slider.disabled).toBe(false);
  expect(slider.value).toBe("1.8");
});

test("double-tap or double-click on the thumb resets cleanly even if tap 1 nudges value", () => {
  const onCommit = vi.fn();
  const { container } = render(<NumberSlider {...props} value={2.1} defaultValue={1.5} onCommit={onCommit} />);
  const control = container.querySelector(".slider__control") as HTMLElement;
  vi.spyOn(control, "getBoundingClientRect").mockReturnValue({
    left: 0, right: 240, top: 0, bottom: 44, width: 240, height: 44, x: 0, y: 0, toJSON: () => ({}),
  });
  // value 2.1 in [0.4, 2.5] -> fraction ~0.81 -> thumbX = 20 + 0.81 * 200 = 182
  const slider = screen.getByRole("slider");
  fireEvent.pointerDown(slider, { pointerId: 1, button: 0, clientX: 186, clientY: 22 });
  fireEvent.change(slider, { target: { value: "2.2" } });
  fireEvent.pointerUp(slider, { pointerId: 1, clientX: 186, clientY: 22 });
  // Tap 1 on thumb should not commit or lock out Tap 2
  expect(onCommit).not.toHaveBeenCalled();

  fireEvent.pointerDown(slider, { pointerId: 1, button: 0, clientX: 186, clientY: 22 });
  fireEvent.pointerUp(slider, { pointerId: 1, clientX: 186, clientY: 22 });
  expect(onCommit).toHaveBeenCalledTimes(1);
  expect(onCommit.mock.calls[0][0]).toBe(1.5);
});
