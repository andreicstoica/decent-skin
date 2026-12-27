/**
 * A simulated Decaid gateway and DE1 for `npm run dev:mock`. It replaces
 * fetch and WebSocket for /api/v1 and /ws/v1, keeps its state in
 * localStorage so a reload resumes, and adds a panel with a Group head button
 * because the real skin cannot start espresso. Never imported by a build.
 */

import { deepMerge as merge } from "./simDecaid";
import { extraProfiles, extraction, measurements, milky, mockHistory, turbo } from "./mockShots";

type Json = Record<string, unknown>;
type Profile = { title: string; beverage_type: string; steps: { name?: string; seconds?: number | string }[] } & Json;

const KEY = "cubby-mock";
const profiles: { id: string; isDefault: boolean; visibility: string; profile: Profile }[] = [
  { id: "p-milky", isDefault: true, visibility: "visible", profile: milky },
  { id: "p-turbo", isDefault: false, visibility: "visible", profile: turbo },
  ...extraProfiles.map(item => ({ ...item, isDefault: false, visibility: "visible" })),
  {
    id: "p-clean", isDefault: true, visibility: "hidden",
    profile: {
      title: "Cleaning/Forward Flush x5", beverage_type: "cleaning",
      steps: Array.from({ length: 9 }, (_, i) => ({ name: i % 2 ? `Pause ${(i + 1) / 2}` : `Pressure rise ${i / 2 + 1}`, seconds: i === 0 ? 20 : 15 })),
    },
  },
];

interface State {
  historySeeded?: boolean;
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

const initial = (): State => ({
  machine: "idle",
  substate: "idle",
  workflow: {
    id: "wf", profile: milky,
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
      favorites: { favoriteIds: ["p-milky", "p-turbo", ...extraProfiles.map(item => item.id)], oneOffReturnId: null },
    },
  },
  historySeeded: true,
  ...mockHistory(),
  speed: 1,
  presence: { userPresenceEnabled: true, sleepTimeoutMinutes: 30 },
});

let state: State = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as State | null;
    if (!saved) return initial();
    if (!saved.historySeeded) {
      const history = mockHistory();
      function appendMissing<T extends { id: string }>(items: T[], seed: T[]) {
        const ids = new Set(items.map((item) => item.id));
        items.push(...seed.filter((item) => !ids.has(item.id)));
      }
      appendMissing(saved.beans, history.beans);
      appendMissing(saved.batches, history.batches);
      appendMissing(saved.shots, history.shots);
      saved.shots.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
      // Upgrade only the two original placeholders, preserving custom steps.
      const { profile } = saved.workflow;
      const oldSteps = profile.title === milky.title ? [{ name: "Fill", seconds: 8 }, { name: "Pour", seconds: 22 }]
        : profile.title === turbo.title ? [{ name: "Pour", seconds: 18 }] : null;
      if (oldSteps && JSON.stringify(profile.steps) === JSON.stringify(oldSteps)) {
        profile.steps = profile.title === milky.title ? milky.steps : turbo.steps;
      }
      saved.historySeeded = true;
    }
    // Match only the original mock steps, leaving user-edited workflows intact.
    const active = saved.workflow.profile;
    const seed = [milky, turbo].find((item) => item.title === active.title);
    if (seed && JSON.stringify(active.steps) === JSON.stringify(seed.steps.map(({ transition: _transition, ...step }) => step))) {
      active.steps = seed.steps;
    }
    return { ...saved, machine: "idle", substate: "idle" };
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
  { id: "scale", name: "Half Decent Scale", type: "scale", state: "connected", available: true },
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
    version: "0.1.3",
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

const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ }
};

// ---- sockets ----

type Listener = { path: string; deliver: (frame: unknown) => void };
const listeners = new Set<Listener>();
const emit = (path: string, frame: unknown) => listeners.forEach((l) => l.path.endsWith(path) && l.deliver(frame));

const water = { currentLevel: 48, refillLevel: 5 };
const settings = {
  gatewayMode: "tracking", themeMode: "system", preferredMachineId: "de1",
  keepAwake: true, blockOnNoScale: true, stopHotWaterAtWeight: false, automaticUpdateCheck: true,
};
const machineSettings = { fan: 50, usb: false, flushTemp: 90, flushTimeout: 5, flushFlow: 6, hotWaterFlow: 8, steamFlow: 1.5, tankTemp: 0 };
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
      if (url.endsWith("/machine/waterLevels")) this.listener.deliver(water);
      if (url.endsWith("/update")) this.listener.deliver(mockUpdate);
      if (url.includes("/scale/snapshot")) this.listener.deliver({ status: scaleConnected ? "connected" : "disconnected" });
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

let scaleConnected = true;
let scaleWeight = 0;
function connectScale(connected: boolean) {
  scaleConnected = connected;
  const status = connected ? "connected" : "disconnected";
  devices.find((device) => device.id === "scale")!.state = status;
  emit("/scale/snapshot", { status });
  render();
}
const nominalSeconds = () => (pull ? ((Date.now() - pull.startedAt) * state.speed) / 1000 : 0);

let mixTemp = 92;
let groupTemp = 92;
let steamTemp = 140;
let heatTick: number | undefined;

const steamTarget = () => Number((state.workflow.steamSettings as Json).targetTemperature);

setInterval(() => {
  // The heater follows its target whenever the machine is awake; 0 is off.
  const steamAim = state.machine === "sleeping" ? 0 : steamTarget();
  steamTemp = steamAim > 0 ? Math.min(steamAim, steamTemp + 0.3 * state.speed) : Math.max(25, steamTemp - 0.05 * state.speed);
  const t = nominalSeconds();
  const curve = pull?.sample(t);
  if (curve && state.workflow.profile.beverage_type === "cleaning") {
    let end = 0;
    const steps = state.workflow.profile.steps;
    const frame = steps.findIndex(step => t < (end += Number(step.seconds)));
    curve.profileFrame = frame < 0 ? steps.length - 1 : frame;
    curve.targetPressure = curve.profileFrame % 2 === 0 ? 2 : 0;
    curve.pressure = curve.targetPressure;
    curve.weight = curve.weightFlow = curve.flow = curve.targetFlow = 0;
  }
  const timestamp = new Date().toISOString();
  if (curve) scaleWeight = curve.weight;
  if (scaleConnected) emit("/scale/snapshot", { timestamp, weight: scaleWeight, weightFlow: curve?.weightFlow ?? 0, battery: 86, timerValue: t });
  emit("/machine/snapshot", {
    timestamp,
    state: { state: state.machine, substate: curve?.substate ?? state.substate },
    flow: curve?.flow ?? 0, pressure: curve?.pressure ?? 0,
    targetFlow: curve?.targetFlow ?? 0, targetPressure: curve?.targetPressure ?? 0,
    mixTemperature: mixTemp, groupTemperature: groupTemp, targetMixTemperature: 92, targetGroupTemperature: 92,
    profileFrame: curve?.profileFrame ?? 0, steamTemperature: steamTemp,
  });
}, 200);

// ---- machine ----

let timer: number | undefined;
let pull: { id: string; startedAt: number; seconds: number; sample: ReturnType<typeof extraction> } | null = null;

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
  const { id, sample } = pull;
  const start = Date.now() - nominal * 1000;
  scaleWeight = sample(nominal).weight;
  pull = null;
  if (state.workflow.profile.beverage_type !== "cleaning") {
    state.shots.unshift({
      id, timestamp: new Date(start).toISOString(), stopReason: "machineEnded",
      workflow: { profile: state.workflow.profile, context: state.workflow.context },
      measurements: measurements(start, nominal, sample, scaleConnected),
      annotations: scaleConnected ? { actualYield: scaleWeight } : {},
    });
  }
  setMachine("idle");
  save();
  emit("/machine/shotState", { event: "state", state: "finished", shotId: id, timestamp: new Date().toISOString(), scaleConnected, scaleLost: false, machineHasAutonomousSAW: false });
}

function pressGroupHead(seconds?: number) {
  if (state.machine !== "idle") return;
  const { profile, context } = state.workflow;
  const duration = profile.steps.reduce((sum, step) => sum + Number(step.seconds ?? 0), 0);
  const total = seconds ?? duration;
  const target = Number((context as Json)?.targetYield ?? profile.target_weight ?? 36);
  const sample = extraction(profile.title, duration || 30, target, Math.random() - 0.8);
  pull = { id: `shot-${Date.now()}`, startedAt: Date.now(), seconds: total, sample };
  setMachine("espresso", "preinfusion");
  emit("/machine/shotState", { event: "state", state: "pouring", shotId: pull.id, timestamp: new Date().toISOString(), scaleConnected, scaleLost: false, machineHasAutonomousSAW: false });
  runFor(total, finishPull);
}

/** Like the DE1: a stop pauses, purges and then goes idle. A second one changes nothing. */
function purgeSteam() {
  if (state.substate === "pouringDone") return;
  setMachine("steam", "pouringDone");
  runFor(5, () => setMachine("idle"));
}

function requestState(next: string) {
  if (next === "espresso") throw new Error("The group head controller owns espresso start");
  if (next === "idle") {
    window.clearTimeout(timer);
    if (pull) finishPull();
    else setMachine("idle");
    return;
  }
  setMachine(next, next === "steam" ? "pouring" : "idle");
  const seconds = next === "flush" ? state.workflow.rinseData.duration : next === "steam" ? Number((state.workflow.steamSettings as Json).duration) : next === "hotWater" || next === "descaling" ? 30 : 0;
  if (seconds > 0) runFor(seconds, () => (next === "steam" ? runFor(3.8, () => setMachine("steam", "puffing")) : setMachine("idle")));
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
      const next = pathname.split("/").pop()!;
      if (next === "idle" && state.machine === "steam") purgeSteam();
      else requestState(next);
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
  if (pathname === "/shots") {
    const query = new URLSearchParams(path.split("?")[1]);
    const offset = Number(query.get("offset") ?? 0);
    const limit = Number(query.get("limit") ?? state.shots.length);
    const items = state.shots.slice(offset, offset + limit).map(({ measurements: _frames, ...summary }) => summary);
    return [200, { items, total: state.shots.length }];
  }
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
      pluginVersion: "0.1.3",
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
        roasterCountry: "Denmark",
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
  if (pathname === "/plugins/packaging-archive.reaplugin/status") return [200, { configured: true }];
  if (/^\/plugins\/packaging-archive\.reaplugin\/(add|remove)$/.test(pathname) && method === "POST") {
    return [200, { rebuilding: true }];
  }
  if (pathname === "/settings" || pathname === "/machine/settings") {
    const current = pathname === "/settings" ? settings : machineSettings;
    if (method === "POST") {
      Object.assign(current, body);
      if (pathname === "/machine/settings" && body && typeof body === "object" && "usb" in body) {
        machineSettings.usb = body.usb === "enable";
      }
    }
    return [200, current];
  }
  if (pathname === "/machine/waterLevels") {
    if (method === "POST") {
      Object.assign(water, body);
      emit(pathname, water);
    }
    return [200, water];
  }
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
  if (pathname === "/scale/tare" && method === "PUT") {
    if (!scaleConnected) return [404, null];
    if (pull) return [400, { type: "block_tare_during_shot" }];
    scaleWeight = 0;
    return [200, null];
  }
  if (pathname === "/devices/scan") {
    connectScale(true);
    return [200, devices];
  }
  if (pathname === "/devices") return [200, devices];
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

function triggerRateShot() {
  window.clearTimeout(timer);
  pull = null;
  const { profile, context } = state.workflow;
  const duration = 28;
  const target = Number((context as Json)?.targetYield ?? profile.target_weight ?? 36);
  const sample = extraction(profile.title, duration, target, 0.15);
  const id = `shot-${Date.now()}`;
  const start = Date.now() - duration * 1000;
  scaleWeight = sample(duration).weight;
  state.shots.unshift({
    id,
    timestamp: new Date(start).toISOString(),
    stopReason: "weightReached",
    workflow: { profile: state.workflow.profile, context: state.workflow.context },
    measurements: measurements(start, duration, sample, scaleConnected),
    annotations: scaleConnected ? { actualYield: scaleWeight } : {},
  });
  setMachine("idle");
  save();
  emit("/machine/shotState", {
    event: "state",
    state: "finished",
    shotId: id,
    timestamp: new Date().toISOString(),
    scaleConnected,
    scaleLost: false,
    machineHasAutonomousSAW: false,
  });
}

function startHeatUp() {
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
    if (elapsed < 4_000) emit("/plugins/time-to-ready.reaplugin/timeToReady", { status: "insufficient_data", remainingTimeMs: null });
    else if (left > 0) emit("/plugins/time-to-ready.reaplugin/timeToReady", { status: "heating", remainingTimeMs: Math.ceil(left / 10_000) * 10_000 });
    else {
      groupTemp = 92;
      mixTemp = 92;
      emit("/plugins/time-to-ready.reaplugin/timeToReady", { status: "reached", remainingTimeMs: 0 });
      window.clearInterval(heatTick);
      heatTick = undefined;
    }
  }, 500);
}

const SCENARIOS = [
  ["idle", "Brew (ready)"],
  ["pulling", "Pulling espresso"],
  ["rate", "Rate shot"],
  ["steam", "Steaming takeover"],
  ["hotWater", "Hot water takeover"],
  ["flush", "Flush takeover"],
  ["heating", "Heat-up countdown"],
  ["lowWater", "Low water warning"],
  ["refill", "Refill water block"],
  ["sleep", "Sleep clock"],
  ["abort", "Shot blocked (no scale)"],
] as const;

type Scenario = (typeof SCENARIOS)[number][0];
let activeScenario: Scenario = "idle";

function applyScenario(next: Scenario) {
  activeScenario = next;
  window.clearInterval(heatTick);
  heatTick = undefined;
  groupTemp = 92;
  mixTemp = 92;
  steamTemp = steamTarget();
  emit("/plugins/time-to-ready.reaplugin/timeToReady", { status: "reached", remainingTimeMs: 0 });

  if (next === "idle") {
    water.currentLevel = 48;
    emit("/machine/waterLevels", { ...water });
    requestState("idle");
  } else if (next === "pulling") {
    water.currentLevel = 48;
    emit("/machine/waterLevels", { ...water });
    if (state.machine !== "idle") requestState("idle");
    pressGroupHead();
  } else if (next === "rate") {
    water.currentLevel = 48;
    emit("/machine/waterLevels", { ...water });
    triggerRateShot();
  } else if (next === "steam" || next === "hotWater" || next === "flush") {
    water.currentLevel = 48;
    emit("/machine/waterLevels", { ...water });
    requestState(next);
  } else if (next === "heating") {
    water.currentLevel = 48;
    emit("/machine/waterLevels", { ...water });
    requestState("idle");
    startHeatUp();
  } else if (next === "lowWater") {
    requestState("idle");
    water.currentLevel = 9;
    emit("/machine/waterLevels", { ...water });
  } else if (next === "refill") {
    requestState("idle");
    water.currentLevel = 4;
    emit("/machine/waterLevels", { ...water });
  } else if (next === "sleep") {
    water.currentLevel = 48;
    emit("/machine/waterLevels", { ...water });
    requestState("sleeping");
  } else if (next === "abort") {
    requestState("idle");
    emit("/machine/shotState", {
      event: "decision",
      state: "idle",
      shotId: null,
      decision: { kind: "abort", reason: "noScale" },
      timestamp: new Date().toISOString(),
      scaleConnected: false,
      scaleLost: false,
      machineHasAutonomousSAW: false,
    });
  }
  render();
}

// ---- panel ----

const panel = document.createElement("div");
panel.setAttribute("style", "position:fixed;left:12px;bottom:12px;right:12px;max-width:fit-content;z-index:9999;display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px;border-radius:8px;font:12px ui-monospace,monospace;background:#111;color:#eee;box-shadow:0 2px 10px rgba(0,0,0,.4)");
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

  const select = document.createElement("select");
  select.setAttribute("aria-label", "Mock full-screen scenario");
  select.setAttribute("style", "font:inherit;padding:6px 8px;border-radius:6px;border:1px solid #555;background:#222;color:#eee;cursor:pointer");
  for (const [id, name] of SCENARIOS) {
    const opt = document.createElement("option");
    opt.value = id;
    opt.textContent = name;
    opt.selected = id === activeScenario;
    select.append(opt);
  }
  select.onchange = () => applyScenario(select.value as Scenario);
  panel.append(select);

  const button = (text: string, onClick: () => void) => {
    const b = document.createElement("button");
    b.textContent = text;
    b.setAttribute("style", "font:inherit;padding:6px 8px;border-radius:6px;border:1px solid #555;background:#222;color:#eee;cursor:pointer");
    b.onclick = onClick;
    panel.append(b);
  };
  button("Group head", () => (state.machine === "espresso" ? requestState("idle") : state.machine === "steam" ? purgeSteam() : pressGroupHead()));
  button(scaleConnected ? "Scale on" : "Scale off", () => connectScale(!scaleConnected));
  const waterTag = water.currentLevel <= water.refillLevel ? "refill" : water.currentLevel / 70 < 0.15 ? "low" : "ok";
  button(`Water: ${waterTag}`, () => {
    water.currentLevel = waterTag === "ok" ? 9 : waterTag === "low" ? 4 : 48;
    emit("/machine/waterLevels", { ...water });
    render();
  });
  button(`Speed ×${state.speed}`, () => { state.speed = state.speed === 1 ? 5 : 1; save(); render(); });
  const isDark = document.documentElement.getAttribute("data-theme") === "dark";
  button(isDark ? "Theme: dark" : "Theme: light", () => {
    const next = isDark ? "light" : "dark";
    settings.themeMode = next;
    document.documentElement.setAttribute("data-theme", next);
    render();
  });
  button("Reset", () => { localStorage.removeItem(KEY); location.reload(); });
  button("–", () => { collapsed = true; render(); });
}
render();
document.addEventListener("DOMContentLoaded", () => document.body.append(panel));
if (document.body) document.body.append(panel);

const launchScenario = new URLSearchParams(window.location.search).get("scenario") as Scenario | null;
if (launchScenario && SCENARIOS.some(([id]) => id === launchScenario)) {
  window.setTimeout(() => applyScenario(launchScenario), 180);
}
