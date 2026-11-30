import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

const realFetch = globalThis.fetch;
const realWebSocket = globalThis.WebSocket;

afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
  globalThis.WebSocket = realWebSocket;
});
