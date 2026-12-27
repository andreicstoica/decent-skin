import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";
import { afterEach, describe, expect, test, vi } from "vitest";

interface PluginManifest {
  id: string;
  name: string;
  author: string;
  description: string;
  version: string;
  apiVersion: number;
  permissions: string[];
  settings: Record<string, { type: string; secure?: boolean; label?: string; description?: string; default?: unknown }>;
  api: Array<{ id: string; type: string }>;
}

interface PluginResponse {
  status: number;
  headers: Record<string, string>;
  body: string;
}

interface PluginInstance {
  id: string;
  version: string;
  onLoad: (settings: Record<string, unknown>) => void;
  onUnload: () => void;
  handleHttpRequest: (req: {
    endpoint: string;
    method: string;
    body?: unknown;
    query?: Record<string, string>;
    headers?: Record<string, string>;
  }) => Promise<PluginResponse>;
}

const pluginDir = resolve(process.cwd(), "plugins/bag-lookup.reaplugin");
const manifest = JSON.parse(readFileSync(resolve(pluginDir, "manifest.json"), "utf8")) as PluginManifest;
const source = readFileSync(resolve(pluginDir, "plugin.js"), "utf8");

type FetchCall = { url: string; init?: RequestInit };

function loadPluginInSandbox(
  fetchImpl: (url: string, init?: RequestInit) => Promise<Response>,
) {
  const logs: string[] = [];
  const fetchCalls: FetchCall[] = [];

  const sandboxFetch = (url: string, init?: RequestInit) => {
    fetchCalls.push({ url, init });
    return fetchImpl(url, init);
  };

  // Mimic Decaid's flutter_js runtime: no URL, atob, Blob, FormData, FileReader, AbortController, or Node globals.
  const context = vm.createContext({
    fetch: sandboxFetch,
    btoa: (str: string) => Buffer.from(str, "binary").toString("base64"),
    setTimeout,
    clearTimeout,
    JSON,
    Date,
    Math,
    Array,
    Object,
    Promise,
    RegExp,
    Number,
    String,
    Boolean,
    Error,
  });

  vm.runInContext(source, context, { filename: "plugin.js" });
  const factory = (context as { createPlugin?: (host: { log: (msg: string) => void }) => PluginInstance }).createPlugin;
  if (!factory) throw new Error("createPlugin not defined");
  const instance = factory({ log: (msg: string) => logs.push(msg) });
  return { instance, logs, fetchCalls };
}

const parseBody = (res: PluginResponse) => JSON.parse(res.body) as Record<string, unknown>;

afterEach(() => {
  vi.useRealTimers();
});

describe("bag-lookup.reaplugin", () => {
  test("manifest and plugin instance identity follow Decaid v0.9.3 schema", () => {
    const { instance } = loadPluginInSandbox(async () => new Response("{}"));
    expect(instance.id).toBe(manifest.id);
    expect(instance.version).toBe(manifest.version);
    expect(manifest.id).toBe("bag-lookup.reaplugin");
    expect(manifest.apiVersion).toBe(1);
    expect(manifest.permissions).toEqual(["log", "api"]);
    expect(manifest.settings.geminiApiKey.secure).toBe(true);
    expect(manifest.settings.geminiApiKey.label).toBeTruthy();
    expect(manifest.settings.geminiApiKey.description).toBeTruthy();
    expect(manifest.api.map((a) => a.id)).toEqual(["status", "read", "lookup"]);
  });

  test("reports unconfigured when settings only contain an isSet redaction marker and sanitizes invalid model/limit", async () => {
    const { instance } = loadPluginInSandbox(async () => new Response("{}"));
    instance.onLoad({
      geminiApiKey: { isSet: false },
      model: "../evil/path?x=1",
      dailyLimit: "42",
    });

    const statusRes = await instance.handleHttpRequest({ endpoint: "status", method: "GET" });
    expect(statusRes.status).toBe(200);
    expect(parseBody(statusRes)).toMatchObject({
      protocolVersion: 1,
      configured: false,
      model: "gemini-helium",
      dailyLimit: 42,
      dailyUsed: 0,
      busy: false,
    });

    const readRes = await instance.handleHttpRequest({
      endpoint: "read",
      method: "POST",
      body: { images: [{ mimeType: "image/jpeg", data: "AAAA" }] },
    });
    expect(readRes.status).toBe(503);
    expect(parseBody(readRes).code).toBe("not_configured");
  });

  test("clamps dailyLimit strings/numbers cleanly and resets usage on UTC day rollover", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-08T23:59:50.000Z"));

    const { instance } = loadPluginInSandbox(async () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ confidence: "high", warnings: [] }) }] } }],
        }),
        { status: 200 },
      ),
    );
    instance.onLoad({ geminiApiKey: "key", dailyLimit: "1" });

    expect((await instance.handleHttpRequest({
      endpoint: "read",
      method: "POST",
      body: { images: [{ mimeType: "image/jpeg", data: "AAAA" }] },
    })).status).toBe(200);

    expect((await instance.handleHttpRequest({
      endpoint: "read",
      method: "POST",
      body: { images: [{ mimeType: "image/jpeg", data: "AAAA" }] },
    })).status).toBe(429);

    vi.setSystemTime(new Date("2026-12-09T00:00:05.000Z"));
    expect((await instance.handleHttpRequest({
      endpoint: "read",
      method: "POST",
      body: { images: [{ mimeType: "image/jpeg", data: "AAAA" }] },
    })).status).toBe(200);

    // Empty string does not disable limit (falls back to 20); negative clamps to 0 (unlimited); >500 clamps to 500.
    instance.onLoad({ geminiApiKey: "key", dailyLimit: "" });
    expect(parseBody(await instance.handleHttpRequest({ endpoint: "status", method: "GET" })).dailyLimit).toBe(20);
    instance.onLoad({ geminiApiKey: "key", dailyLimit: 9999 });
    expect(parseBody(await instance.handleHttpRequest({ endpoint: "status", method: "GET" })).dailyLimit).toBe(500);
    instance.onLoad({ geminiApiKey: "key", dailyLimit: -5 });
    expect(parseBody(await instance.handleHttpRequest({ endpoint: "status", method: "GET" })).dailyLimit).toBe(0);
  });

  test("validates read images, base64, size limits, unknown endpoints, and rejects images on lookup", async () => {
    const { instance, fetchCalls } = loadPluginInSandbox(async () => new Response("{}"));
    instance.onLoad({ geminiApiKey: "secret-key" });

    expect((await instance.handleHttpRequest({ endpoint: "unknown", method: "GET" })).status).toBe(404);
    expect((await instance.handleHttpRequest({ endpoint: "status", method: "POST" })).status).toBe(405);
    expect((await instance.handleHttpRequest({ endpoint: "read", method: "GET" })).status).toBe(405);
    expect((await instance.handleHttpRequest({ endpoint: "lookup", method: "GET" })).status).toBe(405);
    expect((await instance.handleHttpRequest({ endpoint: "read", method: "POST", body: { images: [] } })).status).toBe(400);
    expect((await instance.handleHttpRequest({
      endpoint: "read",
      method: "POST",
      body: { images: [{ mimeType: "image/png", data: "AAAA" }] },
    })).status).toBe(400);
    expect((await instance.handleHttpRequest({
      endpoint: "read",
      method: "POST",
      body: { images: [{ mimeType: "image/jpeg", data: "not!base64" }] },
    })).status).toBe(400);
    expect((await instance.handleHttpRequest({
      endpoint: "read",
      method: "POST",
      body: {
        images: [
          { mimeType: "image/jpeg", data: "A".repeat(470000) },
          { mimeType: "image/jpeg", data: "A".repeat(470000) },
        ],
      },
    })).status).toBe(400);

    const lookupWithImg = await instance.handleHttpRequest({
      endpoint: "lookup",
      method: "POST",
      body: { roaster: "Sey", images: [{ mimeType: "image/jpeg", data: "AAAA" }] },
    });
    expect(lookupWithImg.status).toBe(400);
    expect(fetchCalls).toHaveLength(0);
  });

  test("calls Gemini for /read with x-goog-api-key header, validates date/altitude/weight, and never logs key or photo bytes", async () => {
    const { instance, logs, fetchCalls } = loadPluginInSandbox(async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      roaster: "September",
                      name: "Neon Sorbet",
                      country: "Ethiopia",
                      region: "Guji",
                      producer: "Worka Cooperative",
                      processing: "Natural",
                      variety: ["74110", "74112", "74110"],
                      altitude: [2150, 1950],
                      roastLevel: "Light",
                      roastDate: "2026-02-30",
                      roastDateRaw: "Feb 30, 2026",
                      harvestDate: "2026",
                      weight: -20,
                      decaf: false,
                      tastingNotes: "Peach, bergamot, cocoa",
                      bagNotes: "High elevation Guji natural.",
                      confidence: "high",
                      warnings: [],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );
    instance.onLoad({ geminiApiKey: "AIzaSecretKey123" });

    const photoBytes = "QUJDREVGRw==";
    const res = await instance.handleHttpRequest({
      endpoint: "/read",
      method: "POST",
      body: JSON.stringify({ images: [{ mimeType: "image/jpeg", data: photoBytes }], hint: "September" }),
    });

    expect(res.status).toBe(200);
    expect(fetchCalls).toHaveLength(1);
    expect(fetchCalls[0].url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-helium:generateContent",
    );
    expect(fetchCalls[0].url).not.toContain("AIzaSecretKey123");
    const headers = fetchCalls[0].init?.headers as Record<string, string>;
    expect(headers["x-goog-api-key"]).toBe("AIzaSecretKey123");
    const sentRead = JSON.parse(String(fetchCalls[0].init?.body)) as {
      generationConfig?: { temperature?: number; thinkingConfig?: { thinkingLevel?: string } };
    };
    expect(sentRead.generationConfig?.temperature).toBeUndefined();
    expect(sentRead.generationConfig?.thinkingConfig).toEqual({ thinkingLevel: "LOW" });

    const parsed = parseBody(res);
    expect(parsed.read).toMatchObject({
      roaster: "September",
      name: "Neon Sorbet",
      variety: ["74110", "74112"],
      altitude: [1950, 2150],
      roastDate: null,
      weight: null,
      confidence: "high",
    });

    const joinedLogs = logs.join("\n");
    expect(joinedLogs).not.toContain("AIzaSecretKey123");
    expect(joinedLogs).not.toContain(photoBytes);
  });

  test("falls back when Gemini rejects tools + responseSchema, parses fenced JSON surrounded by prose, sanitizes URLs, and falls back to grounding chunks", async () => {
    let callNum = 0;
    const { instance, fetchCalls } = loadPluginInSandbox(async (_url, init) => {
      callNum += 1;
      const sent = JSON.parse(String(init?.body)) as {
        generationConfig?: { responseMimeType?: string; responseSchema?: unknown };
      };
      if (callNum === 1) {
        expect(sent.generationConfig?.responseMimeType).toBe("application/json");
        expect(sent.generationConfig?.responseSchema).toBeTruthy();
        return new Response(
          JSON.stringify({
            error: { message: "Tool use with a response mime type: 'application/json' is unsupported" },
          }),
          { status: 400 },
        );
      }
      expect(sent.generationConfig?.responseMimeType).toBeUndefined();
      expect(sent.generationConfig?.responseSchema).toBeUndefined();
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: [
                      "Here is what I found for that lot:",
                      "```json",
                      JSON.stringify({
                        match: "exact",
                        country: "Colombia",
                        region: "Huila",
                        producer: "El Diviso",
                        processing: "Washed",
                        variety: ["Pink Bourbon"],
                        altitude: [1850],
                        roastDate: "2026-12-05",
                        weight: 340,
                        farmStory: "Cultivated in southern Huila.",
                        producerNotes: "72-hour fermentation.",
                        roasterRecipe: { dose: 18, yield: 40, timeSeconds: 27, temperatureC: 93, restDays: 14 },
                        sources: [
                          { title: "Bad HTTP", url: "http://example.com/a" },
                          { title: "Local", url: "https://localhost/steal" },
                          { title: "IPv6", url: "https://[::1]/steal" },
                          { title: "Creds", url: "https://user:pass@roaster.com/coffee" },
                          { title: "Private IP", url: "https://192.168.1.50/secret" },
                          { title: "Roaster page", url: "https://SeyCoffee.com/Products/ElDiviso?Ref=1" },
                        ],
                        candidates: [],
                        conflicts: [],
                      }),
                      "```",
                      "Hope that helps!",
                    ].join("\n"),
                  },
                ],
              },
              groundingMetadata: {
                webSearchQueries: ["Sey Coffee El Diviso Pink Bourbon"],
                groundingChunks: [
                  { web: { title: "Fallback", uri: "https://example.org/fallback" } },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
    });

    instance.onLoad({ geminiApiKey: "test-key", dailyLimit: 2 });

    const res = await instance.handleHttpRequest({
      endpoint: "lookup",
      method: "POST",
      body: { roaster: "Sey", name: "El Diviso", variety: "Pink Bourbon, Gesha" },
    });

    expect(res.status).toBe(200);
    expect(fetchCalls).toHaveLength(2);
    const lookup = parseBody(res).lookup as Record<string, unknown>;
    expect(lookup.match).toBe("exact");
    expect(lookup.altitude).toEqual([1850, 1850]);
    expect(lookup.roastDate).toBeUndefined();
    expect(lookup.weight).toBeUndefined();
    expect(lookup.sources).toEqual([
      { title: "Roaster page", url: "https://seycoffee.com/Products/ElDiviso?Ref=1" },
    ]);
    expect(lookup.searchQueries).toEqual(["Sey Coffee El Diviso Pink Bourbon"]);

    const statusRes = await instance.handleHttpRequest({ endpoint: "status", method: "GET" });
    expect(parseBody(statusRes).dailyUsed).toBe(1);

    // Also verify fallback to groundingChunks when model returns no safe sources.
    callNum = 0;
    const { instance: fallbackInst } = loadPluginInSandbox(async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      match: "likely",
                      sources: [{ title: "Unsafe", url: "http://example.com" }],
                      candidates: [],
                      conflicts: [],
                    }),
                  },
                ],
              },
              groundingMetadata: {
                groundingChunks: [
                  { web: { title: "Grounding Page", uri: "https://roaster.example.com/lot" } },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );
    fallbackInst.onLoad({ geminiApiKey: "test-key" });
    const fbRes = await fallbackInst.handleHttpRequest({
      endpoint: "lookup",
      method: "POST",
      body: { roaster: "Sey", name: "El Diviso" },
    });
    expect(parseBody(fbRes).lookup).toMatchObject({
      sources: [{ title: "Grounding Page", url: "https://roaster.example.com/lot" }],
    });
  });

  test("maps upstream Gemini errors and network/JSON failures cleanly", async () => {
    const { instance } = loadPluginInSandbox(async () => new Response("{}", { status: 401 }));
    instance.onLoad({ geminiApiKey: "bad-key" });
    const r401 = await instance.handleHttpRequest({ endpoint: "lookup", method: "POST", body: { roaster: "Sey" } });
    expect(r401.status).toBe(502);
    expect(parseBody(r401).code).toBe("invalid_api_key");

    const { instance: i429 } = loadPluginInSandbox(async () => new Response("{}", { status: 429 }));
    i429.onLoad({ geminiApiKey: "k" });
    const r429 = await i429.handleHttpRequest({ endpoint: "lookup", method: "POST", body: { roaster: "Sey" } });
    expect(r429.status).toBe(429);
    expect(parseBody(r429).code).toBe("provider_rate_limited");

    const { instance: i500 } = loadPluginInSandbox(async () =>
      new Response(JSON.stringify({ error: { message: "Backend error on search" } }), { status: 500 }),
    );
    i500.onLoad({ geminiApiKey: "k" });
    const r500 = await i500.handleHttpRequest({ endpoint: "lookup", method: "POST", body: { roaster: "Sey" } });
    expect(r500.status).toBe(502);
    expect(parseBody(r500).code).toBe("provider_error");
    expect(String(parseBody(r500).error)).toContain("Backend error on search");

    const { instance: iBadJson } = loadPluginInSandbox(async () => new Response("not-json", { status: 200 }));
    iBadJson.onLoad({ geminiApiKey: "k" });
    const rBad = await iBadJson.handleHttpRequest({ endpoint: "lookup", method: "POST", body: { roaster: "Sey" } });
    expect(rBad.status).toBe(502);
    expect(parseBody(rBad).code).toBe("invalid_provider_response");

    const { instance: iNet } = loadPluginInSandbox(async () => {
      throw new Error("socket closed");
    });
    iNet.onLoad({ geminiApiKey: "k" });
    const rNet = await iNet.handleHttpRequest({ endpoint: "lookup", method: "POST", body: { roaster: "Sey" } });
    expect(rNet.status).toBe(502);
    expect(parseBody(rNet).code).toBe("network_error");
  });

  test("enforces single in-flight lock, daily limit, and generation fencing across onUnload", async () => {
    let releaseFirst!: () => void;
    const { instance } = loadPluginInSandbox(
      () =>
        new Promise<Response>((resolve) => {
          releaseFirst = () =>
            resolve(
              new Response(
                JSON.stringify({
                  candidates: [{ content: { parts: [{ text: JSON.stringify({ confidence: "high", warnings: [] }) }] } }],
                }),
                { status: 200 },
              ),
            );
        }),
    );
    instance.onLoad({ geminiApiKey: "key", dailyLimit: 1 });

    const p1 = instance.handleHttpRequest({
      endpoint: "read",
      method: "POST",
      body: { images: [{ mimeType: "image/jpeg", data: "AAAA" }] },
    });
    const concurrent = await instance.handleHttpRequest({
      endpoint: "lookup",
      method: "POST",
      body: { roaster: "Sey", name: "Worka" },
    });
    expect(concurrent.status).toBe(429);
    expect(parseBody(concurrent).code).toBe("busy");

    // Unload mid-flight resets lock and fences stale response when reloaded.
    instance.onUnload();
    expect(parseBody(await instance.handleHttpRequest({ endpoint: "status", method: "GET" }))).toMatchObject({
      configured: false,
      busy: false,
    });

    instance.onLoad({ geminiApiKey: "key", dailyLimit: 1 });
    releaseFirst();
    const stale = await p1;
    expect(stale.status).toBe(503);
    expect(parseBody(stale).code).toBe("plugin_reloaded");
    expect(parseBody(await instance.handleHttpRequest({ endpoint: "status", method: "GET" })).dailyUsed).toBe(0);
  });

  test.each([
    ["2026-12-27", "--12-16", "12/16", "2026-12-16"],
    ["2026-12-27", "2025-12-16", "12/16", "2026-12-16"],
    ["2026-12-27", "2025-12-16", "Roasted Dec 16", "2026-12-16"],
    ["2027-01-05", "--12-28", "12/28", "2026-12-28"],
    ["2026-12-27", "--12-28", "12/28", "2026-12-28"],
    ["2027-03-10", "--02-29", "2/29", "2024-02-29"],
    ["2026-12-27", "2025-12-16", "12/16/25", "2025-12-16"],
    ["2026-12-27", "2025-12-16", "16DEC25", "2025-12-16"],
    ["2026-12-27", "2025-12-16", "121625", "2025-12-16"],
    ["2026-12-27", "2025-12-16", "16 DIC 25", "2025-12-16"],
    ["2026-12-27", "2025-12-16", "16 d\u00e9c. 25", "2025-12-16"],
    ["2026-12-27", "2025-10-05", "05-OKT-25", "2025-10-05"],
    ["2026-12-27", "2025-12-01", "Dec '25", "2025-12-01"],
    ["2026-12-27", "2025-12-16", "Decaf 12/16", "2026-12-16"],
    ["2026-12-27", "2027-03-01", "03/01/2027", null],
    ["2026-12-27", "--13-40", "13/40", null],
  ])("on %s reads roast date %s printed as '%s' as %s", async (today, roastDate, roastDateRaw, expected) => {
    vi.useFakeTimers({ now: new Date(`${today}T12:00:00Z`) });
    const text = JSON.stringify({ roastDate, roastDateRaw, confidence: "high", warnings: [] });
    const { instance } = loadPluginInSandbox(async () =>
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 }),
    );
    instance.onLoad({ geminiApiKey: "key" });
    const res = await instance.handleHttpRequest({
      endpoint: "read",
      method: "POST",
      body: { images: [{ mimeType: "image/jpeg", data: "AAAA" }] },
    });
    expect(parseBody(res).read).toMatchObject({ roastDate: expected, roastDateRaw });
  });

  test("ignores thought parts and configures thinkingLevel for gemini-4-hydrogen and gemini-3.8-flash", async () => {
    const { instance, fetchCalls } = loadPluginInSandbox(async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { thought: true, text: "Internal reasoning with { malformed json" },
                  {
                    text: JSON.stringify({
                      match: "exact",
                      country: "Ethiopia",
                      sources: [{ title: "Sey", url: "https://seycoffee.com/worka" }],
                      candidates: [],
                      conflicts: [],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    instance.onLoad({ geminiApiKey: "key", model: "gemini-4-hydrogen" });
    const res4 = await instance.handleHttpRequest({
      endpoint: "lookup",
      method: "POST",
      body: { roaster: "Sey", name: "Worka" },
    });
    expect(res4.status).toBe(200);
    expect(parseBody(res4)).toMatchObject({
      model: "gemini-4-hydrogen",
      lookup: { match: "exact", country: "Ethiopia" },
    });
    const body4 = JSON.parse(String(fetchCalls[0].init?.body)) as {
      tools?: unknown[];
      generationConfig?: { temperature?: number; thinkingConfig?: { thinkingLevel?: string } };
    };
    expect(body4.tools).toEqual([{ googleSearch: {} }]);
    expect(body4.generationConfig?.temperature).toBeUndefined();
    expect(body4.generationConfig?.thinkingConfig).toEqual({ thinkingLevel: "LOW" });

    instance.onLoad({ geminiApiKey: "key", model: "gemini-3.8-flash" });
    const res3 = await instance.handleHttpRequest({
      endpoint: "lookup",
      method: "POST",
      body: { roaster: "Sey", name: "Worka" },
    });
    expect(res3.status).toBe(200);
    expect(fetchCalls[1].url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent",
    );
    const body3 = JSON.parse(String(fetchCalls[1].init?.body)) as {
      generationConfig?: { temperature?: number; thinkingConfig?: { thinkingLevel?: string } };
    };
    expect(body3.generationConfig?.temperature).toBe(0.2);
    expect(body3.generationConfig?.thinkingConfig).toEqual({ thinkingLevel: "LOW" });
  });

  test("retries transient 503 once and maps persistent 503 / 404 clearly without burning daily quota on 503", async () => {
    vi.useFakeTimers();

    let attempts = 0;
    const { instance: retryInst } = loadPluginInSandbox(async () => {
      attempts += 1;
      if (attempts === 1) return new Response("overloaded", { status: 503 });
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ confidence: "high", warnings: [] }) }] } }],
        }),
        { status: 200 },
      );
    });
    retryInst.onLoad({ geminiApiKey: "k", model: "gemini-3.8-flash" });

    const pending = retryInst.handleHttpRequest({
      endpoint: "read",
      method: "POST",
      body: { images: [{ mimeType: "image/jpeg", data: "AAAA" }] },
    });
    await vi.advanceTimersByTimeAsync(900);
    const recovered = await pending;
    expect(recovered.status).toBe(200);
    expect(attempts).toBe(2);
    expect(parseBody(await retryInst.handleHttpRequest({ endpoint: "status", method: "GET" })).dailyUsed).toBe(1);

    const { instance: persistent503 } = loadPluginInSandbox(async () => new Response("overloaded", { status: 503 }));
    persistent503.onLoad({ geminiApiKey: "k", model: "gemini-3.8-flash" });
    const p503 = persistent503.handleHttpRequest({
      endpoint: "read",
      method: "POST",
      body: { images: [{ mimeType: "image/jpeg", data: "AAAA" }] },
    });
    await vi.advanceTimersByTimeAsync(900);
    const failed503 = await p503;
    expect(failed503.status).toBe(503);
    expect(parseBody(failed503)).toMatchObject({ code: "provider_unavailable" });
    expect(parseBody(await persistent503.handleHttpRequest({ endpoint: "status", method: "GET" })).dailyUsed).toBe(0);

    const { instance: i404 } = loadPluginInSandbox(async () => new Response("not found", { status: 404 }));
    i404.onLoad({ geminiApiKey: "k", model: "geminie-3.8-flash" });
    const r404 = await i404.handleHttpRequest({
      endpoint: "read",
      method: "POST",
      body: { images: [{ mimeType: "image/jpeg", data: "AAAA" }] },
    });
    expect(r404.status).toBe(502);
    expect(parseBody(r404)).toMatchObject({ code: "model_not_found" });
    expect(String(parseBody(r404).error)).toContain("geminie-3.8-flash");
  });
});
