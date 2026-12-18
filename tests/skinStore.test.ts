import { beforeEach, describe, expect, test } from "vitest";
import { deleteSkinStoreKey, invalidateSkinStore, readSkinStoreKey, writeSkinStoreKey } from "../src/api/skinStore.ts";
import { fakeGateway } from "./support/gateway.ts";

const FULL = "GET /store/decent-skin?full=1";

describe("skinStore", () => {
  beforeEach(() => invalidateSkinStore());

  test("serves the keys loaded together at startup from one full read", async () => {
    const gw = fakeGateway();
    gw.on(FULL, () => ({
      json: { favorites: { favoriteIds: ["a"] }, settings: { tankFullMm: 70 } },
      headers: { ETag: '"v1"' },
    }));

    const [favorites, settings] = await Promise.all([readSkinStoreKey("favorites"), readSkinStoreKey("settings")]);

    expect(favorites).toEqual({ favoriteIds: ["a"] });
    expect(settings).toEqual({ tankFullMm: 70 });
    expect(gw.calls).toEqual([FULL]);
  });

  test("concurrent reads share one in-flight full request", async () => {
    const gw = fakeGateway();
    gw.on(FULL, () => ({ json: { a: 1, b: 2 } }));

    const [a, b] = await Promise.all([readSkinStoreKey("a"), readSkinStoreKey("b")]);

    expect(a).toBe(1);
    expect(b).toBe(2);
    expect(gw.calls.filter((c) => c === FULL)).toHaveLength(1);
  });

  test("every later read revalidates with If-None-Match", async () => {
    const gw = fakeGateway();
    gw.on(FULL, () => ({ json: { favorites: { favoriteIds: ["a"] } }, headers: { ETag: '"v1"' } }));
    await readSkinStoreKey("favorites");

    gw.on(FULL, () => ({ status: 304 }));
    expect(await readSkinStoreKey("favorites")).toEqual({ favoriteIds: ["a"] });

    expect(gw.calls.filter((c) => c === FULL)).toHaveLength(2);
    expect(gw.requestHeaders[1]["if-none-match"]).toBe('"v1"');
  });

  test("a read right after another device's write sees the new value", async () => {
    const gw = fakeGateway();
    gw.on(FULL, () => ({ json: { settings: { minShotSeconds: 0 } }, headers: { ETag: '"v1"' } }));
    await readSkinStoreKey("settings");

    // The phone changes the setting; the gateway now has a new version.
    gw.on(FULL, () => ({ json: { settings: { minShotSeconds: 8 } }, headers: { ETag: '"v2"' } }));
    expect(await readSkinStoreKey("settings")).toEqual({ minShotSeconds: 8 });
  });

  test("a read after a write never joins a request that began before it", async () => {
    const gw = fakeGateway();
    let version = 1;
    gw.on(FULL, () => ({ json: { settings: { v: version } }, headers: { ETag: `"v${version}"` } }));
    gw.on("POST /store/decent-skin/settings", () => {
      version = 2;
      return { json: {} };
    });

    const early = readSkinStoreKey("settings");
    await writeSkinStoreKey("settings", { v: 2 });
    const late = readSkinStoreKey("settings");

    expect(await early).toEqual({ v: 1 });
    expect(await late).toEqual({ v: 2 });
  });

  test("an in-flight full read started before a write cannot poison cache or ETag", async () => {
    let resolveEarly!: (response: Response) => void;
    const calls: Array<{ url: string; ifNoneMatch: string | null }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      const headers = new Headers(init?.headers);
      calls.push({ url, ifNoneMatch: headers.get("if-none-match") });
      if ((init?.method ?? "GET").toUpperCase() === "POST") {
        return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (calls.length === 1) {
        return new Promise<Response>((resolve) => { resolveEarly = resolve; });
      }
      if (headers.get("if-none-match") === '"v1"') {
        return new Response(null, { status: 304 });
      }
      return new Response(JSON.stringify({ settings: { v: 2 } }), {
        status: 200,
        headers: { "Content-Type": "application/json", ETag: '"v2"' },
      });
    }) as typeof fetch;

    const early = readSkinStoreKey("settings");
    await writeSkinStoreKey("settings", { v: 2 });
    resolveEarly(
      new Response(JSON.stringify({ settings: { v: 1 } }), {
        status: 200,
        headers: { "Content-Type": "application/json", ETag: '"v1"' },
      }),
    );
    expect(await early).toEqual({ v: 1 });

    const late = await readSkinStoreKey("settings");
    expect(late).toEqual({ v: 2 });
    expect(calls[calls.length - 1]?.ifNoneMatch).toBeNull();
  });

  test("a key absent from the map reads as undefined", async () => {
    const gw = fakeGateway();
    gw.on(FULL, () => ({ json: { favorites: { favoriteIds: [] } } }));

    expect(await readSkinStoreKey("settings")).toBeUndefined();
  });

  test("a write invalidates the cached map", async () => {
    const gw = fakeGateway();
    const state: Record<string, unknown> = { favorites: { favoriteIds: ["a"] } };
    gw.on(FULL, () => ({ json: state }));
    gw.on("POST /store/decent-skin/favorites", (body) => {
      state.favorites = body;
      return { json: {} };
    });

    expect(await readSkinStoreKey("favorites")).toEqual({ favoriteIds: ["a"] });
    await writeSkinStoreKey("favorites", { favoriteIds: ["a", "b"] });
    expect(await readSkinStoreKey("favorites")).toEqual({ favoriteIds: ["a", "b"] });

    expect(gw.calls.filter((c) => c === FULL)).toHaveLength(2);
  });

  test("a delete invalidates the cached map", async () => {
    const gw = fakeGateway();
    const state: Record<string, unknown> = { favorites: { favoriteIds: ["a"] } };
    gw.on(FULL, () => ({ json: state }));
    gw.on("DELETE /store/decent-skin/favorites", () => {
      delete state.favorites;
      return { json: {} };
    });

    expect(await readSkinStoreKey("favorites")).toEqual({ favoriteIds: ["a"] });
    await deleteSkinStoreKey("favorites");
    expect(await readSkinStoreKey("favorites")).toBeUndefined();

    expect(gw.calls.filter((c) => c === FULL)).toHaveLength(2);
  });

  test("falls back to the per-key GET when the full read fails", async () => {
    const gw = fakeGateway();
    gw.on(FULL, () => ({ status: 500 }));
    gw.on("GET /store/decent-skin/favorites", () => ({ json: { favoriteIds: ["x"] } }));

    expect(await readSkinStoreKey("favorites")).toEqual({ favoriteIds: ["x"] });
    expect(gw.calls).toContain(FULL);
    expect(gw.calls).toContain("GET /store/decent-skin/favorites");
  });

  test("falls back to the per-key GET when an older gateway returns a key list", async () => {
    const gw = fakeGateway();
    gw.on(FULL, () => ({ json: ["favorites"] }));

    expect(await readSkinStoreKey("settings")).toBeUndefined();
    expect(gw.calls).toContain(FULL);
    expect(gw.calls).toContain("GET /store/decent-skin/settings");
  });
});
