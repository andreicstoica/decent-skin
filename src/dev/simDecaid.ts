/**
 * Pure, DOM-free deterministic Decaid + DE1 protocol simulator shared between
 * `mockGateway.ts` and the deterministic simulation tests (`tests/dst.test.ts`).
 * Never imported by production builds.
 */

export type Json = Record<string, unknown>;

export interface Rng {
  next: () => number;
  int: (min: number, max: number) => number;
  chance: (probability: number) => boolean;
  pick: <T>(items: readonly T[]) => T;
}

export function mulberry32(seed: number): Rng {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    chance: (probability) => next() < probability,
    pick: <T>(items: readonly T[]): T => {
      if (items.length === 0) throw new Error("Cannot pick from an empty list");
      return items[Math.floor(next() * items.length)] as T;
    },
  };
}

interface ScheduledTask {
  id: number;
  at: number;
  fn: () => void;
}

export class VirtualClock {
  private currentMs = 0;
  private nextId = 1;
  private tasks: ScheduledTask[] = [];

  constructor(startMs = 0) {
    this.currentMs = startMs;
  }

  now(): number {
    return this.currentMs;
  }

  setTimeout(fn: () => void, delayMs: number): number {
    const id = this.nextId++;
    const at = this.currentMs + Math.max(0, delayMs);
    this.tasks.push({ id, at, fn });
    this.tasks.sort((a, b) => a.at - b.at || a.id - b.id);
    return id;
  }

  clearTimeout(id: number | undefined): void {
    if (id === undefined) return;
    this.tasks = this.tasks.filter((task) => task.id !== id);
  }

  advanceBy(ms: number): void {
    const target = this.currentMs + Math.max(0, ms);
    while (this.tasks.length > 0) {
      const head = this.tasks[0];
      if (!head || head.at > target) break;
      this.tasks.shift();
      this.currentMs = head.at;
      head.fn();
    }
    this.currentMs = target;
  }

  flushAll(maxSteps = 500): void {
    for (let step = 0; step < maxSteps && this.tasks.length > 0; step++) {
      const head = this.tasks.shift();
      if (!head) break;
      this.currentMs = head.at;
      head.fn();
    }
  }
}

export function deepMerge(base: Json, patch: Json): Json {
  const out: Json = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    const current = out[key];
    out[key] =
      current &&
      value &&
      typeof current === "object" &&
      typeof value === "object" &&
      !Array.isArray(current) &&
      !Array.isArray(value)
        ? deepMerge(current as Json, value as Json)
        : value;
  }
  return out;
}

export type GatewayMode = "tracking" | "full";

export interface SimShot {
  id: string;
  timestamp: string;
  durationSeconds: number;
  remaining404Reads: number;
  deleted: boolean;
}

export interface SimDecaidOptions {
  mode?: GatewayMode;
  clock?: VirtualClock;
}

export class SimDecaid {
  readonly clock: VirtualClock;
  readonly mode: GatewayMode;
  machineState = "idle";
  machineSubstate = "idle";
  workflow: Json = { profile: { title: "Sey Turbo", beverage_type: "espresso" } };
  workflowRevision = 1;
  onMachineProfile: string | null = null;
  store = new Map<string, unknown>();
  storeVersion = 1;
  shots: SimShot[] = [];
  espressoStartAttempts = 0;
  calls: string[] = [];

  faults = {
    failStoreWrite: false,
    failShotDelete: false,
    failStop: false,
    failWorkflowPut: false,
    failMachineProfilePost: false,
    shotReadStatus: 0,
  };

  private nextShotNum = 1;

  constructor(options: SimDecaidOptions = {}) {
    this.mode = options.mode ?? "tracking";
    this.clock = options.clock ?? new VirtualClock(Date.UTC(2026, 11, 18, 12, 0, 0));
  }

  etag(): string {
    return `"v${this.storeVersion}"`;
  }

  restartHost(): void {
    this.workflowRevision = 1;
  }

  putMachineState(next: string): { status: number; body: Json } {
    this.calls.push(`PUT /machine/state/${next}`);
    if (next === "espresso") {
      this.espressoStartAttempts += 1;
      throw new Error("Invariant violation: client attempted PUT /machine/state/espresso");
    }
    if (next === "idle" && this.faults.failStop) {
      return { status: 503, body: { error: "stop failed" } };
    }
    this.machineState = next;
    this.machineSubstate = next === "espresso" ? "pouring" : "idle";
    return { status: 200, body: {} };
  }

  putWorkflow(patch: Json): { status: number; body: Json } {
    this.calls.push("PUT /workflow");
    if (this.faults.failWorkflowPut) {
      return { status: 500, body: { error: "workflow write failed" } };
    }
    this.workflow = deepMerge(this.workflow, patch);
    this.workflowRevision += 1;
    return { status: 200, body: this.workflow };
  }

  postMachineProfile(profile: { title?: string }): { status: number; body: Json | null } {
    this.calls.push("POST /machine/profile");
    if (this.faults.failMachineProfilePost) {
      return { status: 500, body: { error: "device write failed" } };
    }
    this.onMachineProfile = profile.title ?? null;
    return { status: 200, body: null };
  }

  writeStore(key: string, value: unknown): { status: number } {
    this.calls.push(`POST /store/decent-skin/${key}`);
    if (this.faults.failStoreWrite) return { status: 500 };
    this.store.set(key, structuredClone(value));
    this.storeVersion += 1;
    return { status: 200 };
  }

  deleteStore(key: string): { status: number } {
    this.calls.push(`DELETE /store/decent-skin/${key}`);
    if (this.faults.failStoreWrite) return { status: 500 };
    this.store.delete(key);
    this.storeVersion += 1;
    return { status: 200 };
  }

  readStoreFull(ifNoneMatch?: string | null): { status: number; etag: string; body: Json | null } {
    this.calls.push("GET /store/decent-skin?full=1");
    const currentEtag = this.etag();
    if (ifNoneMatch && ifNoneMatch === currentEtag) {
      return { status: 304, etag: currentEtag, body: null };
    }
    return { status: 200, etag: currentEtag, body: Object.fromEntries(this.store.entries()) };
  }

  createShot(opts: {
    durationSeconds: number;
    cleaning?: boolean;
    delayed404Reads?: number;
  }): SimShot {
    const id = `shot-${this.nextShotNum++}`;
    const shot: SimShot = {
      id,
      timestamp: new Date(this.clock.now()).toISOString(),
      durationSeconds: opts.durationSeconds,
      remaining404Reads: opts.delayed404Reads ?? 0,
      deleted: false,
    };
    if (!opts.cleaning) {
      this.shots.unshift(shot);
    }
    return shot;
  }

  readShot(id: string): { status: number; body: SimShot | null } {
    this.calls.push(`GET /shots/${id}`);
    if (this.faults.shotReadStatus >= 400) {
      return { status: this.faults.shotReadStatus, body: null };
    }
    const shot = this.shots.find((item) => item.id === id && !item.deleted);
    if (!shot) return { status: 404, body: null };
    if (shot.remaining404Reads > 0) {
      shot.remaining404Reads -= 1;
      return { status: 404, body: null };
    }
    return { status: 200, body: shot };
  }

  readLatestShot(): { status: number; body: { id: string } | null } {
    this.calls.push("GET /shots/latest");
    const latest = this.shots.find((item) => !item.deleted);
    return latest ? { status: 200, body: { id: latest.id } } : { status: 404, body: null };
  }

  deleteShot(id: string): { status: number } {
    this.calls.push(`DELETE /shots/${id}`);
    if (this.faults.failShotDelete) return { status: 500 };
    const shot = this.shots.find((item) => item.id === id && !item.deleted);
    if (!shot) return { status: 404 };
    shot.deleted = true;
    return { status: 200 };
  }
}
