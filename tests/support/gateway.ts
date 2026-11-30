import { createElement, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

type Handler = (body: unknown) => { status?: number; json?: unknown } | undefined;

export interface FakeGateway {
  /** "METHOD /path" for every request, in order (path without /api/v1). */
  calls: string[];
  /** Register a handler for "METHOD /path"; the latest registration wins. */
  on: (route: string, handler: Handler) => void;
}

/**
 * Replaces fetch with a route table for the Decaid REST API. Unrouted
 * requests answer 404, like a missing store key. tests/setup.ts restores fetch.
 */
export function fakeGateway(): FakeGateway {
  const routes = new Map<string, Handler>();
  const calls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input.toString());
    const path = url.pathname.replace(/^\/api\/v1/, "") + url.search;
    const route = `${(init?.method ?? "GET").toUpperCase()} ${path}`;
    calls.push(route);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    const result = routes.get(route)?.(body) ?? { status: 404, json: { error: "not found" } };
    return new Response(JSON.stringify(result.json ?? null), {
      status: result.status ?? 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
  return { calls, on: (route, handler) => routes.set(route, handler) };
}

/** A fresh TanStack Query client per test, with retries off. */
export function queryWrapper() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children);
}

interface FakeSocketInstance {
  url: string;
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: { data: string }) => void) | null;
  onclose: ((event: Event) => void) | null;
  onerror: ((event: Event) => void) | null;
}

export interface FakeSockets {
  /** Deliver one JSON frame to every open socket whose URL ends with `path`. */
  push: (path: string, frame: unknown) => void;
}

/** Replaces WebSocket with in-memory sockets that tests feed frames into. */
export function fakeSockets(): FakeSockets {
  const open: FakeSocketInstance[] = [];
  class FakeSocket implements FakeSocketInstance {
    onopen: FakeSocketInstance["onopen"] = null;
    onmessage: FakeSocketInstance["onmessage"] = null;
    onclose: FakeSocketInstance["onclose"] = null;
    onerror: FakeSocketInstance["onerror"] = null;
    readonly url: string;
    constructor(url: string) {
      this.url = url;
      open.push(this);
      queueMicrotask(() => this.onopen?.(new Event("open")));
    }
    send() {}
    close() {
      const index = open.indexOf(this);
      if (index >= 0) open.splice(index, 1);
    }
  }
  globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;
  return {
    push: (path, frame) => {
      for (const socket of open.filter((s) => s.url.endsWith(path))) socket.onmessage?.({ data: JSON.stringify(frame) });
    },
  };
}
