import { describe, expect, test } from "vitest";
import { connectionErrorFromFrame, formatDeviceError } from "../src/api/useDevices.ts";

describe("device connection error display", () => {
  test("connectionErrorFromFrame returns null when no error is present", () => {
    expect(connectionErrorFromFrame(null)).toBeNull();
    expect(connectionErrorFromFrame({})).toBeNull();
    expect(connectionErrorFromFrame({ connectionStatus: null })).toBeNull();
    expect(connectionErrorFromFrame({ connectionStatus: {} })).toBeNull();
    expect(connectionErrorFromFrame({ connectionStatus: { error: null } })).toBeNull();
  });

  test("connectionErrorFromFrame extracts a structured error", () => {
    const frame = {
      devices: [{ id: "1", type: "scale" }],
      connectionStatus: { error: { message: "Scale failed", suggestion: "Wake it" } },
    };
    expect(connectionErrorFromFrame(frame)).toEqual({ message: "Scale failed", suggestion: "Wake it" });
  });

  test("formatDeviceError joins the message and any suggestion", () => {
    expect(formatDeviceError({ message: "Scale Decent Scale failed to connect.", suggestion: "Wake the scale and try again." }))
      .toBe("Scale Decent Scale failed to connect. Wake the scale and try again.");
    expect(formatDeviceError({ message: "Adapter off" })).toBe("Adapter off");
    expect(formatDeviceError({ suggestion: "Only a suggestion" })).toBe("Only a suggestion");
  });

  test("formatDeviceError is null when there is nothing to say", () => {
    expect(formatDeviceError(null)).toBeNull();
    expect(formatDeviceError({})).toBeNull();
    expect(formatDeviceError({ message: "  " })).toBeNull();
  });
});
