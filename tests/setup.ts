import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
import { resetTelemetryStore } from "../src/api/telemetryStore.ts";

// jsdom has no layout; components that measure (the shot chart) only need it to exist.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const realFetch = globalThis.fetch;
const realWebSocket = globalThis.WebSocket;

afterEach(() => {
  cleanup();
  resetTelemetryStore();
  globalThis.fetch = realFetch;
  globalThis.WebSocket = realWebSocket;
});
