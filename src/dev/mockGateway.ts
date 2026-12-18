/**
 * A simulated Decaid gateway and DE1 for `npm run dev:mock`. It replaces
 * fetch and WebSocket for /api/v1 and /ws/v1, keeps its state in
 * localStorage so a reload resumes, and adds a panel with a Group head button
 * because the real skin cannot start espresso. Never imported by a build.
 */

import { deepMerge as merge } from "./simDecaid";

type Json = Record<string, unknown>;
type Profile = { title: string; beverage_type: string; steps: { name?: string; seconds?: number | string }[] } & Json;

const KEY = "cubby-mock";
const MILKY_PROFILE: Profile = { title: "Flow profile for milky drinks", beverage_type: "espresso", target_weight: 36, steps: [{ name: "Fill", seconds: 8 }, { name: "Pour", seconds: 22 }] };
const profiles: { id: string; isDefault: boolean; visibility: string; profile: Profile }[] = [
  { id: "p-milky", isDefault: true, visibility: "visible", profile: MILKY_PROFILE },
  { id: "p-turbo", isDefault: false, visibility: "visible", profile: { title: "Sey Turbo", beverage_type: "espresso", target_weight: 40, steps: [{ name: "Pour", seconds: 18 }] } },
  { id: "p-classic", isDefault: false, visibility: "visible", profile: { title: "Classic 9 bar", beverage_type: "espresso", target_weight: 36, steps: [{ name: "Preinfusion", seconds: 6 }, { name: "Pour", seconds: 24 }] } },
  { id: "p-bloom", isDefault: false, visibility: "visible", profile: { title: "Blooming espresso", beverage_type: "espresso", target_weight: 45, steps: [{ name: "Fill", seconds: 5 }, { name: "Bloom", seconds: 20 }, { name: "Pour", seconds: 22 }] } },
  { id: "p-lever", isDefault: false, visibility: "visible", profile: { title: "Lever", beverage_type: "espresso", target_weight: 38, steps: [{ name: "Fill", seconds: 7 }, { name: "Pour", seconds: 25 }] } },
  {
    id: "p-clean", isDefault: true, visibility: "hidden",
    profile: {
      title: "Cleaning/Forward Flush x5", beverage_type: "cleaning",
      steps: Array.from({ length: 9 }, (_, i) => ({ name: i % 2 ? `Pause ${(i + 1) / 2}` : `Pressure rise ${i / 2 + 1}`, seconds: i === 0 ? 20 : 15 })),
    },
  },
];

interface State {
  machine: string;
  substate: string;
  workflow: Json & { profile: Profile; rinseData: { duration: number; targetTemperature: number; flow: number } };
  store: Record<string, unknown>;
  beans: (Json & { id: string })[];
  batches: (Json & { id: string; beanId: string })[];
  shots: (Json & { id: string; timestamp: string })[];
  speed: number;
  presence: { userPresenceEnabled: boolean; sleepTimeoutMinutes: number };
}

const initialBeans = (): (Json & { id: string })[] => [
  { id: "bean-neon", roaster: "September", name: "Neon Sorbet", country: "Ethiopia", processing: "Natural" },
  { id: "bean-sey", roaster: "Sey", name: "Worka", country: "Ethiopia", processing: "Washed" },
];

const initialBatches = (): (Json & { id: string; beanId: string })[] => [
  { id: "batch-neon", beanId: "bean-neon", roastDate: "2026-11-01T00:00:00.000Z", weightRemaining: 180 },
  { id: "batch-sey", beanId: "bean-sey", roastDate: "2026-10-20T00:00:00.000Z", weightRemaining: 250, frozen: true },
];

const initial = (): State => ({
  machine: "idle",
  substate: "idle",
  workflow: {
    id: "wf", profile: MILKY_PROFILE,
    context: {
      coffeeName: "Neon Sorbet", coffeeRoaster: "September", beanBatchId: "batch-neon",
      targetDoseWeight: 18, targetYield: 36, grinderSetting: "12",
      grinderId: "grinder-niche", grinderModel: "Niche Zero",
    },
    rinseData: { targetTemperature: 90, duration: 5, flow: 6 },
    steamSettings: { targetTemperature: 150, duration: 40, flow: 0.9 },
    hotWaterData: { targetTemperature: 90, duration: 35, volume: 120, flow: 8 },
  },
  store: {
    "/store/decent-skin": {
      favorites: { favoriteIds: ["p-milky", "p-turbo", "p-classic", "p-bloom", "p-lever"], oneOffReturnId: null },
    },
  },
  beans: initialBeans(),
  batches: initialBatches(),
  shots: [sampleShot()],
  speed: 5,
  presence: { userPresenceEnabled: true, sleepTimeoutMinutes: 30 },
});

let state: State = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as State | null;
    return saved ? { ...initial(), ...saved, machine: "idle", substate: "idle" } : initial();
  } catch {
    return initial();
  }
})();
const grinders = [
  { id: "grinder-niche", model: "Niche Zero", burrs: "63 mm", settingSmallStep: 0.1 },
  { id: "grinder-pietro", model: "Pietro", burrs: "flat", settingSmallStep: 0.5 },
];
const devices = [
  { id: "de1", name: "DE1", type: "machine", state: "connected", available: true },
  { id: "scale", name: "Half Decent Scale", type: "scale", state: "disconnected", available: true },
];
const mockPlugins: {
  id: string;
  name: string;
  author: string;
  description: string;
  version: string;
  apiVersion: number;
  permissions: string[];
  loaded: boolean;
  autoLoad: boolean;
  source: Json | null;
  settings: Record<string, Json>;
}[] = [
  {
    id: "bag-lookup.reaplugin",
    name: "Bag Lookup",
    author: "Andrei Stoica",
    description: "Reads coffee bag photos and looks up roaster origin notes using Google Gemini.",
    version: "0.1.2",
    apiVersion: 1,
    permissions: ["log", "api"],
    loaded: true,
    autoLoad: true,
    source: { kind: "github_branch", repo: "andreicstoica/decent-skin", branch: "plugin-dist" },
    settings: {
      geminiApiKey: {
        type: "string",
        label: "Gemini API key",
        description: "Google AI Studio API key used to read bag photos and search roaster pages.",
        secure: true,
      },
      model: {
        type: "string",
        label: "Gemini model",
        description: "Gemini model ID used for bag reading and web lookup (e.g. gemini-4-hydrogen or gemini-3.8-flash).",
        default: "gemini-4-hydrogen",
      },
      dailyLimit: {
        type: "number",
        label: "Daily request limit",
        description: "Maximum Gemini API calls per UTC day (0 disables the limit).",
        default: 20,
      },
    },
  },
  {
    id: "visualizer.reaplugin",
    name: "Visualizer",
    author: "Decent",
    description: "Syncs espresso shots with visualizer.coffee.",
    version: "1.5.11",
    apiVersion: 1,
    permissions: ["log", "api", "events.shots"],
    loaded: true,
    autoLoad: true,
    source: null,
    settings: {
      AutoUpload: {
        type: "boolean",
        label: "Upload shots automatically",
        description: "Upload shots automatically when they finish.",
        default: false,
      },
      LengthThreshold: {
        type: "number",
        label: "Minimum shot length",
        description: "Only upload shots longer than this many seconds.",
        default: 5,
      },
    },
  },
];
const mockPluginSettings: Record<string, Json> = {
  "bag-lookup.reaplugin": { geminiApiKey: "mock-key", model: "gemini-4-hydrogen", dailyLimit: 20 },
  "visualizer.reaplugin": { AutoUpload: true, LengthThreshold: 5 },
};

function redactedPluginSettings(pluginId: string): Json {
  const plugin = mockPlugins.find((p) => p.id === pluginId);
  const raw = mockPluginSettings[pluginId] ?? {};
  const out: Json = {};
  for (const [key, schema] of Object.entries(plugin?.settings ?? {})) {
    if (schema.secure) {
      out[key] = { isSet: typeof raw[key] === "string" && (raw[key] as string).length > 0 };
    } else if (raw[key] !== undefined) {
      out[key] = raw[key];
    }
  }
  return out;
}

function sampleShot() {
  const start = Date.parse("2026-11-28T15:04:00.000Z");
  const at = (s: number, substate: string) => ({
    machine: {
      timestamp: new Date(start + s * 1000).toISOString(),
      state: { substate },
      pressure: Math.min(9, s * 0.6),
      flow: s < 6 ? 3.2 : 1.8,
      targetPressure: 8,
      targetFlow: 2,
    },
    scale: { weight: Math.max(0, s - 6) * 1.6, weightFlow: s < 6 ? 0 : 1.6 },
  });
  const frames = Array.from({ length: 28 }, (_, i) => at(i, i < 8 ? "preinfusion" : "pouring"));
  return {
    id: "shot-demo",
    timestamp: new Date(start).toISOString(),
    stopReason: "targetWeight",
    workflow: {
      profile: { title: "Sey Turbo" },
      context: {
        coffeeName: "Neon Sorbet", coffeeRoaster: "September", beanBatchId: "batch-neon",
        grinderSetting: "12", grinderModel: "Niche Zero", grinderId: "grinder-niche",
        targetDoseWeight: 18, targetYield: 36,
      },
    },
    measurements: [...frames, at(28, "pouringDone")],
    annotations: { enjoyment: 8, espressoNotes: "Sweet, then cocoa." },
  };
}

const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ }
};

// ---- sockets ----

type Listener = { path: string; deliver: (frame: unknown) => void };
const listeners = new Set<Listener>();
const emit = (path: string, frame: unknown) => listeners.forEach((l) => l.path.endsWith(path) && l.deliver(frame));

let workflowRevision = 0;
const mockUpdate = { phase: "available", currentVersion: "0.9.3", latestVersion: "0.9.4", releaseUrl: "https://github.com/decentespresso/decaid/releases/tag/v0.9.4", installable: true };
const workflowEvent = (event: string) => ({ version: 1, id: crypto.randomUUID(), timestamp: new Date().toISOString(), event, data: { revision: workflowRevision, workflow: state.workflow } });

class MockSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  readyState = 0;
  onopen: ((e: Event) => void) | null = null;
  onmessage: ((e: MessageEvent) => void) | null = null;
  onclose: ((e: Event) => void) | null = null;
  onerror: ((e: Event) => void) | null = null;
  private listener: Listener;
  readonly url: string;
  constructor(url: string) {
    super();
    this.url = url;
    this.listener = { path: new URL(url).pathname, deliver: (frame) => this.onmessage?.(new MessageEvent("message", { data: JSON.stringify(frame) })) };
    listeners.add(this.listener);
    setTimeout(() => {
      this.readyState = 1;
      this.onopen?.(new Event("open"));
      if (url.endsWith("/app/events")) this.listener.deliver(workflowEvent("workflow.snapshot"));
      if (url.endsWith("/update")) this.listener.deliver(mockUpdate);
      if (url.includes("/scale/snapshot")) this.listener.deliver({ status: "disconnected" });
    }, 30);
  }
  send(raw: string) {
    if (!this.url.endsWith("/update")) return;
    const { command } = JSON.parse(raw) as { command?: string };
    if (command === "check") {
      this.listener.deliver({ phase: "checking" });
      setTimeout(() => this.listener.deliver(mockUpdate), 300);
    }
    if (command === "install") this.listener.deliver({ error: "Installation requires approval on the Android device", reason: "local_approval_required" });
  }
  close() {
    listeners.delete(this.listener);
    this.readyState = 3;
  }
}

/** A plausible shot shape so the live line and the ghost have something to draw. Each pull varies a little. */
let pullVariation = 1;
function shotCurve(seconds: number) {
  const pressure = Math.min(9, seconds * 1.4) * pullVariation;
  const flow = seconds < 6 ? 4 - seconds * 0.4 : 1.6 + 0.4 * Math.sin(seconds / 4);
  return { pressure, flow, weightFlow: seconds < 7 ? 0 : flow * 0.9 };
}
const nominalSeconds = () => (pull ? ((Date.now() - pull.startedAt) * state.speed) / 1000 : 0);

let mixTemp = 92;
let groupTemp = 92;
let steamTemp = 140;
let heatTick: number | undefined;

setInterval(() => {
  const pouring = state.machine === "espresso";
  const curve = shotCurve(nominalSeconds());
  emit("/machine/snapshot", {
    timestamp: new Date().toISOString(),
    state: { state: state.machine, substate: state.substate },
    flow: pouring ? curve.flow : 0, pressure: pouring ? curve.pressure : 0, targetFlow: 0, targetPressure: 0,
    mixTemperature: mixTemp, groupTemperature: groupTemp, targetMixTemperature: 92, targetGroupTemperature: 92,
    profileFrame: 0, steamTemperature: steamTemp,
  });
}, 200);

// ---- machine ----

let timer: number | undefined;
let pull: { id: string; startedAt: number; seconds: number } | null = null;

function setMachine(machine: string, substate = machine === "espresso" ? "pouring" : "idle") {
  state.machine = machine;
  state.substate = substate;
  render();
}

function runFor(seconds: number, then: () => void) {
  window.clearTimeout(timer);
  timer = window.setTimeout(then, (seconds * 1000) / state.speed);
}

function finishPull() {
  if (!pull) return;
  const nominal = Math.min(pull.seconds, ((Date.now() - pull.startedAt) * state.speed) / 1000);
  const id = pull.id;
  const start = Date.now() - nominal * 1000;
  pull = null;
  if (state.workflow.profile.beverage_type !== "cleaning") {
    const at = (s: number, substate: string) => {
      const c = shotCurve(s);
      return { machine: { timestamp: new Date(start + s * 1000).toISOString(), state: { substate }, pressure: c.pressure, flow: c.flow }, scale: { weightFlow: c.weightFlow } };
    };
    const frames = Array.from({ length: Math.max(2, Math.floor(nominal * 2)) }, (_, i) => at(i / 2, i / 2 < 6 ? "preinfusion" : "pouring"));
    state.shots.unshift({
      id, timestamp: new Date(start).toISOString(), stopReason: "machineEnded",
      workflow: { profile: state.workflow.profile, context: state.workflow.context },
      measurements: [...frames, at(nominal + 1, "pouringDone")], annotations: {},
    });
  }
  setMachine("idle");
  save();
  emit("/machine/shotState", { event: "state", state: "finished", shotId: id, timestamp: new Date().toISOString(), scaleConnected: false, scaleLost: false, machineHasAutonomousSAW: false });
}

function pressGroupHead(seconds?: number) {
  if (state.machine !== "idle") return;
  const total = seconds ?? state.workflow.profile.steps.reduce((sum, step) => sum + Number(step.seconds ?? 0), 0);
  pull = { id: `shot-${Date.now()}`, startedAt: Date.now(), seconds: total };
  pullVariation = 0.85 + Math.random() * 0.25;
  setMachine("espresso", "preinfusion");
  emit("/machine/shotState", { event: "state", state: "pouring", shotId: pull.id, timestamp: new Date().toISOString(), scaleConnected: false, scaleLost: false, machineHasAutonomousSAW: false });
  window.setTimeout(() => state.machine === "espresso" && setMachine("espresso", "pouring"), 400);
  runFor(total, finishPull);
}

function requestState(next: string) {
  if (next === "espresso") throw new Error("The group head controller owns espresso start");
  if (next === "idle") {
    window.clearTimeout(timer);
    if (pull) finishPull();
    else setMachine("idle");
    return;
  }
  setMachine(next);
  const seconds = next === "flush" ? state.workflow.rinseData.duration : next === "steam" || next === "hotWater" ? 30 : 0;
  if (seconds > 0) runFor(seconds, () => setMachine("idle"));
}

// ---- REST ----

function route(method: string, path: string, body: unknown): [number, unknown] {
  const pathname = path.split("?")[0] ?? "";
  if (pathname.startsWith("/profiles")) return [200, profiles];
  if (pathname === "/workflow") {
    if (method === "PUT") {
      state.workflow = merge(state.workflow, body as Json) as State["workflow"];
      workflowRevision++;
      emit("/app/events", workflowEvent("workflow.updated"));
      save();
    }
    return [200, state.workflow];
  }
  if (pathname === "/machine/profile" && method === "POST") return [200, null];
  if (pathname === "/machine/heartbeat" && method === "POST") return [200, { timeout: state.presence.sleepTimeoutMinutes * 60 }];
  if (pathname === "/presence/settings") {
    if (method === "POST") {
      state.presence = { ...state.presence, ...(body as Partial<State["presence"]>) };
      save();
    }
    return [200, { ...state.presence, schedules: [] }];
  }
  if (pathname === "/update") return [200, mockUpdate];
  if (pathname === "/webui/skins/update" && method === "POST") return [200, { results: [{ item: "decent-skin", status: "alreadyCurrent" }] }];
  if (pathname.startsWith("/machine/state/") && method === "PUT") {
    try {
      requestState(pathname.split("/").pop()!);
      return [200, {}];
    } catch (error) {
      return [400, { error: String(error) }];
    }
  }
  if (pathname.startsWith("/store/")) {
    // Bulk reads must include per-key writes, just like Decaid's store.
    if (method === "GET" && path.includes("?full=1")) {
      const prefix = `${pathname}/`;
      const entries = Object.entries(state.store)
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, value]) => [decodeURIComponent(key.slice(prefix.length)), value]);
      return [200, { ...(state.store[pathname] as Json ?? {}), ...Object.fromEntries(entries) }];
    }
    if (method === "GET") return pathname in state.store ? [200, state.store[pathname]] : [404, { error: "not found" }];
    if (method === "POST") state.store[pathname] = body;
    if (method === "DELETE") delete state.store[pathname];
    save();
    return [200, {}];
  }
  if (pathname === "/shots") return [200, { items: state.shots, total: state.shots.length }];
  if (pathname === "/shots/latest") return state.shots[0] ? [200, state.shots[0]] : [404, { error: "none" }];
  if (pathname.startsWith("/shots/")) {
    const id = decodeURIComponent(pathname.slice("/shots/".length));
    const index = state.shots.findIndex((s) => s.id === id);
    if (index < 0) return [404, { error: "not found" }];
    const existing = state.shots[index];
    if (!existing) return [404, { error: "not found" }];
    if (method === "DELETE") state.shots.splice(index, 1);
    if (method === "PUT") state.shots[index] = { ...merge(existing, body as Json), id: existing.id, timestamp: existing.timestamp };
    save();
    return [200, state.shots[index] ?? {}];
  }
  if (pathname === "/plugins/visualizer.reaplugin/forwardSyncNow" && method === "POST") {
    const shotId = (body as Json | undefined)?.shotId;
    const shot = state.shots.find((s) => s.id === shotId);
    if (!shot) return [400, { ok: false, result: { error: "shot not found" } }];
    const extras = ((shot.annotations as Json | undefined)?.extras ?? {}) as Json;
    if (!extras.visualizerId) return [200, { ok: true, result: { skipped: "no mapping" } }];
    return [200, { ok: true, result: { ok: true, visualizerId: extras.visualizerId } }];
  }
  if (pathname === "/plugins/visualizer.reaplugin/upload" && method === "POST") {
    const shotId = (body as Json | undefined)?.shotId;
    const shot = state.shots.find((s) => s.id === shotId);
    if (!shot) return [400, { error: "shotId is required" }];
    const visualizerId = "vis-demo";
    const annotations = (shot.annotations ?? {}) as Json;
    const extras = { ...((annotations.extras ?? {}) as Json), visualizerId };
    shot.annotations = { ...annotations, extras };
    save();
    return [202, { visualizer_id: visualizerId, tag_sync_pending: true }];
  }
  if (pathname === "/plugins" && method === "GET") {
    return [200, mockPlugins];
  }
  if (pathname === "/plugins/update" && method === "POST") {
    return [200, {
      message: "Plugin update check complete",
      results: [{ item: "bag-lookup.reaplugin", status: "alreadyCurrent" }],
    }];
  }
  if (pathname.startsWith("/plugins/")) {
    const parts = pathname.slice("/plugins/".length).split("/");
    const pluginId = decodeURIComponent(parts[0] ?? "");
    const action = parts[1];
    const plugin = mockPlugins.find((p) => p.id === pluginId);
    if (plugin && action === "settings" && method === "GET") {
      return [200, redactedPluginSettings(pluginId)];
    }
    if (plugin && action === "settings" && method === "POST") {
      const current = mockPluginSettings[pluginId] ?? {};
      const patch = (body ?? {}) as Json;
      for (const [key, val] of Object.entries(patch)) {
        if (val === null) delete current[key];
        else current[key] = val;
      }
      mockPluginSettings[pluginId] = current;
      return [200, redactedPluginSettings(pluginId)];
    }
    if (plugin && (action === "enable" || action === "disable") && method === "POST") {
      plugin.loaded = action === "enable";
      plugin.autoLoad = action === "enable";
      return [200, { message: `Plugin ${action}d`, id: plugin.id }];
    }
  }
  if (pathname === "/plugins/bag-lookup.reaplugin/status" && method === "GET") {
    const plugin = mockPlugins.find((p) => p.id === "bag-lookup.reaplugin");
    if (!plugin?.loaded) return [404, { error: "not loaded" }];
    const settings = mockPluginSettings["bag-lookup.reaplugin"] ?? {};
    return [200, {
      protocolVersion: 1,
      pluginVersion: "0.1.2",
      configured: Boolean(settings.geminiApiKey),
      model: typeof settings.model === "string" && settings.model ? settings.model : "gemini-4-hydrogen",
      dailyLimit: typeof settings.dailyLimit === "number" ? settings.dailyLimit : 20,
      dailyUsed: 1,
      busy: false,
    }];
  }
  if (pathname === "/plugins/bag-lookup.reaplugin/read" && method === "POST") {
    const settings = mockPluginSettings["bag-lookup.reaplugin"] ?? {};
    const activeModel = typeof settings.model === "string" && settings.model ? settings.model : "gemini-4-hydrogen";
    return [200, {
      model: activeModel,
      read: {
        roaster: "La Cabra",
        name: "El Vergel Pink Bourbon",
        country: "Colombia",
        region: "Tolima",
        producer: "Bayter Family",
        processing: "Washed",
        variety: ["Pink Bourbon"],
        altitude: [1550, 1750],
        roastLevel: "Light",
        roastDate: null,
        roastDateRaw: null,
        harvestDate: "2026",
        weight: 250,
        decaf: false,
        decafProcess: null,
        species: "arabica",
        tastingNotes: "Blood orange, jasmine, panela",
        bagNotes: "Grown in Fresno, Tolima by the Bayter family.",
        confidence: "high",
        warnings: ["Roast date not clearly stamped on bag"],
      },
    }];
  }
  if (pathname === "/plugins/bag-lookup.reaplugin/lookup" && method === "POST") {
    const settings = mockPluginSettings["bag-lookup.reaplugin"] ?? {};
    const activeModel = typeof settings.model === "string" && settings.model ? settings.model : "gemini-4-hydrogen";
    const q = (body ?? {}) as Json;
    const roaster = typeof q.roaster === "string" && q.roaster ? q.roaster : "La Cabra";
    const coffee = typeof q.name === "string" && q.name ? q.name : "El Vergel";
    return [200, {
      model: activeModel,
      lookup: {
        match: "exact",
        country: "Colombia",
        region: "Tolima",
        producer: "Bayter Family / Finca El Vergel",
        processing: "Washed",
        variety: ["Pink Bourbon"],
        altitude: [1550, 1750],
        roastLevel: "Light",
        harvestDate: "2026",
        decaf: false,
        decafProcess: null,
        species: "arabica",
        tastingNotes: "Blood orange, jasmine, panela",
        farmStory: `${coffee} from ${roaster} is cultivated at high elevation in Fresno, Tolima with extended washed fermentation.`,
        producerNotes: "Selective hand picking followed by 36-hour submerged fermentation and raised-bed drying.",
        roasterRecipe: {
          dose: 18,
          yield: 42,
          timeSeconds: 26,
          temperatureC: 93,
          restDays: 14,
          notes: "Rest 2 weeks off roast; pulls sweetly at a 1:2.3 turbo or blooming profile.",
        },
        sources: [{ title: `${roaster} — ${coffee}`, url: "https://lacabra.com/products/el-vergel" }],
        candidates: [],
        conflicts: [],
      },
    }];
  }
  if (pathname === "/settings") return [200, { gatewayMode: "tracking", themeMode: "system", preferredMachineId: "de1" }];
  if (pathname === "/beans") {
    if (method === "POST") {
      const input = (body ?? {}) as Json;
      const created = {
        id: `bean-${Date.now()}`,
        decaf: false,
        archived: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        ...input,
      };
      state.beans.push(created);
      save();
      return [201, created];
    }
    return [200, state.beans.filter((b) => !b.archived)];
  }
  if (pathname.startsWith("/beans/") && pathname.endsWith("/batches")) {
    const beanId = decodeURIComponent(pathname.slice("/beans/".length, -"/batches".length));
    if (method === "POST") {
      const input = (body ?? {}) as Json;
      const created = {
        id: `batch-${Date.now()}`,
        beanId,
        frozen: false,
        archived: false,
        weightRemaining: input.weight ?? null,
        ...input,
      };
      state.batches.push(created);
      save();
      return [201, created];
    }
    return [200, state.batches.filter((b) => b.beanId === beanId && !b.archived)];
  }
  if (pathname.startsWith("/beans/")) {
    const id = decodeURIComponent(pathname.slice("/beans/".length));
    const idx = state.beans.findIndex((b) => b.id === id);
    if (idx < 0) return [404, { error: "not found" }];
    const existing = state.beans[idx];
    if (!existing) return [404, { error: "not found" }];
    if (method === "PUT") {
      state.beans[idx] = { ...existing, ...(body as Json), id: existing.id, updatedAt: new Date().toISOString() };
      save();
    }
    return [200, state.beans[idx]];
  }
  if (pathname === "/bean-batches") return [200, state.batches.filter((b) => !b.archived)];
  if (pathname.startsWith("/bean-batches/")) {
    const id = decodeURIComponent(pathname.slice("/bean-batches/".length));
    const idx = state.batches.findIndex((b) => b.id === id);
    if (idx < 0) return [404, { error: "not found" }];
    const existing = state.batches[idx];
    if (!existing) return [404, { error: "not found" }];
    if (method === "PUT") {
      state.batches[idx] = { ...existing, ...(body as Json), id: existing.id, beanId: existing.beanId };
      save();
    }
    return [200, state.batches[idx]];
  }
  if (pathname === "/grinders") return [200, grinders];
  if (pathname === "/devices") return [200, devices];
  if (pathname === "/machine/settings") return [200, { fan: 50, usb: false, flushTemp: 90, flushTimeout: 5, flushFlow: 6, hotWaterFlow: 8, steamFlow: 1.5, tankTemp: 0 }];
  if (/^\/(grinders|devices|presence\/schedules|webui\/skins)$/.test(pathname)) return [200, []];
  return [404, { error: "mock: no route" }];
}

const realFetch = window.fetch.bind(window);
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  if (!url.pathname.startsWith("/api/v1")) return realFetch(input, init);
  const body = init?.body ? JSON.parse(String(init.body)) : undefined;
  const [status, json] = route((init?.method ?? "GET").toUpperCase(), url.pathname.slice(7) + url.search, body);
  await new Promise((resolve) => setTimeout(resolve, 60));
  return new Response(JSON.stringify(json), { status, headers: { "Content-Type": "application/json" } });
};
window.WebSocket = MockSocket as unknown as typeof WebSocket;

// ---- panel ----

const panel = document.createElement("div");
panel.setAttribute("style", "position:fixed;left:12px;bottom:12px;z-index:9999;display:flex;gap:6px;align-items:center;padding:8px;border-radius:8px;font:12px ui-monospace,monospace;background:#111;color:#eee;box-shadow:0 2px 10px rgba(0,0,0,.4)");
let collapsed = false;
function render() {
  panel.innerHTML = "";
  if (collapsed) {
    const open = document.createElement("button");
    open.textContent = `mock: ${state.machine}`;
    open.setAttribute("style", "font:inherit;padding:4px 6px;border:0;background:none;color:#eee;cursor:pointer");
    open.onclick = () => { collapsed = false; render(); };
    panel.append(open);
    return;
  }
  const label = document.createElement("span");
  label.textContent = `mock DE1: ${state.machine}${state.machine === "espresso" ? ` (${state.workflow.profile.title})` : ""}`;
  panel.append(label);
  const button = (text: string, onClick: () => void) => {
    const b = document.createElement("button");
    b.textContent = text;
    b.setAttribute("style", "font:inherit;padding:6px 8px;border-radius:6px;border:1px solid #555;background:#222;color:#eee;cursor:pointer");
    b.onclick = onClick;
    panel.append(b);
  };
  button("Group head", () => (state.machine === "espresso" ? requestState("idle") : pressGroupHead()));
  button("3s shot", () => pressGroupHead(3));
  button(`Speed ×${state.speed}`, () => { state.speed = state.speed === 1 ? 5 : 1; save(); render(); });
  button("Heat-up", () => {
    // The time-to-ready plugin's sequence while a woken DE1 warms in plain idle.
    window.clearInterval(heatTick);
    const totalMs = 90_000;
    const started = Date.now();
    groupTemp = 26;
    mixTemp = 30;
    steamTemp = 35;
    heatTick = window.setInterval(() => {
      const elapsed = (Date.now() - started) * state.speed;
      const p = Math.min(1, elapsed / totalMs);
      const left = totalMs - elapsed;
      groupTemp = 26 + (92 - 26) * p;
      mixTemp = 30 + (92 - 30) * p;
      steamTemp = 35 + (140 - 35) * p;
      if (elapsed < 4_000) emit("/plugins/time-to-ready.reaplugin/timeToReady", { status: "insufficient_data", remainingTimeMs: null });
      else if (left > 0) emit("/plugins/time-to-ready.reaplugin/timeToReady", { status: "heating", remainingTimeMs: Math.ceil(left / 1000) * 1000 });
      else {
        groupTemp = 92;
        mixTemp = 92;
        steamTemp = 140;
        emit("/plugins/time-to-ready.reaplugin/timeToReady", { status: "reached", remainingTimeMs: 0 });
        window.clearInterval(heatTick);
        heatTick = undefined;
      }
    }, 500);
  });
  button("Abort", () => emit("/machine/shotState", { event: "decision", state: "idle", shotId: null, decision: { kind: "abort", reason: "noScale" }, timestamp: new Date().toISOString(), scaleConnected: false, scaleLost: false, machineHasAutonomousSAW: false }));
  button("Reset", () => { localStorage.removeItem(KEY); location.reload(); });
  button("–", () => { collapsed = true; render(); });
}
render();
document.addEventListener("DOMContentLoaded", () => document.body.append(panel));
if (document.body) document.body.append(panel);
