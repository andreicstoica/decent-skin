import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Stepper } from "../src/components/ui/Stepper";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function setup() {
  const onMore = vi.fn();
  render(<Stepper label="Dose" value="18.0" less="Less" more="More" onLess={() => {}} onMore={onMore} />);
  return { onMore, more: screen.getByRole("button", { name: "More" }) };
}

const touch = { pointerId: 1, pointerType: "touch", button: 0 };

test("a touch tap steps once, though the pointer leaves before the click", () => {
  const { onMore, more } = setup();
  for (let tap = 1; tap <= 3; tap++) {
    fireEvent.pointerDown(more, touch);
    fireEvent.pointerUp(more, touch);
    fireEvent.pointerLeave(more, touch);
    fireEvent.click(more, { detail: 1 });
    expect(onMore).toHaveBeenCalledTimes(tap);
  }
});

test("leaving the button stops a hold", () => {
  const { onMore, more } = setup();
  fireEvent.pointerDown(more, touch);
  vi.advanceTimersByTime(520);
  expect(onMore).toHaveBeenCalledTimes(4);
  fireEvent.pointerLeave(more, touch);
  vi.advanceTimersByTime(1000);
  expect(onMore).toHaveBeenCalledTimes(4);
});

test("a keyboard click still steps after a press that left the button", () => {
  const { onMore, more } = setup();
  fireEvent.pointerDown(more, touch);
  fireEvent.pointerLeave(more, touch);
  fireEvent.click(more, { detail: 0 });
  expect(onMore).toHaveBeenCalledTimes(2);
});

test("a secondary pen or mouse button does nothing", () => {
  const { onMore, more } = setup();
  fireEvent.pointerDown(more, { pointerId: 1, pointerType: "pen", button: 2 });
  vi.advanceTimersByTime(1000);
  expect(onMore).not.toHaveBeenCalled();
});

test("dragging out and back with a mouse steps once", () => {
  const { onMore, more } = setup();
  const mouse = { pointerId: 1, pointerType: "mouse", button: 0 };
  fireEvent.pointerDown(more, mouse);
  fireEvent.pointerLeave(more, mouse);
  fireEvent.pointerUp(more, mouse);
  fireEvent.click(more, { detail: 1 });
  expect(onMore).toHaveBeenCalledTimes(1);
});

test("a cancelled press stops repeating", () => {
  const { onMore, more } = setup();
  fireEvent.pointerDown(more, touch);
  fireEvent.pointerCancel(more, touch);
  vi.advanceTimersByTime(1000);
  expect(onMore).toHaveBeenCalledTimes(1);
});
