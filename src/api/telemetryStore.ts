import { memo, useEffect, useRef, useSyncExternalStore } from "react";
import { EXTRACTING, isScaleStatus, type MachineSnapshot, type ScaleFrame } from "./types";
import { useJsonChannel } from "./useJsonSocket";
import type { TracePoint } from "./useShotTrace";
import { steadyFrame, type TimeToReadyFrame } from "./useTimeToReady";
import { waterInfo, type WaterInfo, type WaterLevels } from "./useWater";

export type SocketStatus = "connecting" | "open" | "closed";

export interface ScaleState {
  weight: number | null;
  weightFlow: number | null;
  battery: number | null;
  connected: boolean;
  socket: SocketStatus;
}

export interface TelemetryState {
  snapshot: MachineSnapshot | null;
  machineSocket: SocketStatus;
  scale: ScaleState;
  waterLevels: WaterLevels | null;
  timeToReady: TimeToReadyFrame | null;
  /** Steam heater temperature just before the running steam began; null when unknown. */
  steamStartTemperature: number | null;
  trace: TracePoint[];
  elapsed: number;
}

const EMPTY_TRACE: TracePoint[] = [];

function initialState(): TelemetryState {
  return {
    snapshot: null,
    machineSocket: "connecting",
    scale: {
      weight: null,
      weightFlow: null,
      battery: null,
      connected: false,
      socket: "connecting",
    },
    waterLevels: null,
    timeToReady: null,
    steamStartTemperature: null,
    trace: EMPTY_TRACE,
    elapsed: 0,
  };
}

let state: TelemetryState = initialState();
const listeners = new Set<() => void>();
let traceStartedAt: number | null = null;
let traceLastAt = -Infinity;
let timerStartedAt: number | null = null;
let timerInterval: number | undefined;
let timeToReadyExpiry: number | undefined;

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): TelemetryState {
  return state;
}

function stopTimer() {
  if (timerInterval !== undefined) {
    window.clearInterval(timerInterval);
    timerInterval = undefined;
  }
  timerStartedAt = null;
}

function startTimer() {
  if (timerStartedAt !== null) return;
  timerStartedAt = Date.now();
  timerInterval = window.setInterval(() => {
    if (timerStartedAt === null) return;
    const elapsed = (Date.now() - timerStartedAt) / 1000;
    if (elapsed === state.elapsed) return;
    state = { ...state, elapsed };
    emit();
  }, 100);
}

export function pushMachineSnapshot(next: MachineSnapshot) {
  const prevExtracting = !!state.snapshot && EXTRACTING.has(state.snapshot.state.substate);
  const nextExtracting = EXTRACTING.has(next.state.substate);
  const espressoExtracting = next.state.state === "espresso" && nextExtracting;

  let elapsed = state.elapsed;
  if (!nextExtracting) {
    stopTimer();
  } else if (!prevExtracting) {
    stopTimer();
    elapsed = 0;
    startTimer();
  }

  let trace = state.trace;
  if (next.state.substate === "preparingForShot") {
    traceStartedAt = null;
    traceLastAt = -Infinity;
    trace = EMPTY_TRACE;
  } else if (!espressoExtracting) {
    traceStartedAt = null;
  } else {
    const now = performance.now();
    const first = traceStartedAt === null;
    if (first || now - traceLastAt >= 90) {
      const start = traceStartedAt ?? now;
      traceStartedAt = start;
      traceLastAt = now;
      const point: TracePoint = {
        t: (now - start) / 1000,
        pressure: next.pressure,
        flow: next.flow,
        weightFlow: state.scale.weightFlow,
        targetPressure: next.targetPressure,
        targetFlow: next.targetFlow,
        profileFrame: next.profileFrame,
      };
      trace = first ? [point] : [...trace, point];
    }
  }

  const steamStartTemperature = next.state.state !== "steam" ? null
    : state.snapshot?.state.state === "steam" ? state.steamStartTemperature
    : state.snapshot?.steamTemperature ?? null;

  state = { ...state, snapshot: next, elapsed, trace, steamStartTemperature };
  emit();
}

export function setMachineSocketStatus(status: SocketStatus) {
  if (state.machineSocket === status) return;
  state = { ...state, machineSocket: status };
  emit();
}

export function pushScaleFrame(frame: ScaleFrame) {
  if (isScaleStatus(frame)) {
    const connected = frame.status === "connected";
    const weight = connected ? state.scale.weight : null;
    const weightFlow = connected ? state.scale.weightFlow : null;
    if (
      state.scale.connected === connected &&
      state.scale.weight === weight &&
      state.scale.weightFlow === weightFlow
    ) {
      return;
    }
    state = { ...state, scale: { ...state.scale, connected, weight, weightFlow } };
    emit();
    return;
  }
  const battery = frame.battery ?? null;
  if (
    state.scale.connected &&
    state.scale.weight === frame.weight &&
    state.scale.weightFlow === frame.weightFlow &&
    state.scale.battery === battery
  ) {
    return;
  }
  state = {
    ...state,
    scale: {
      ...state.scale,
      connected: true,
      weight: frame.weight,
      weightFlow: frame.weightFlow,
      battery,
    },
  };
  emit();
}

export function setScaleSocketStatus(status: SocketStatus) {
  if (state.scale.socket === status) return;
  state = { ...state, scale: { ...state.scale, socket: status } };
  emit();
}

export function pushWaterLevels(levels: WaterLevels) {
  if (
    state.waterLevels?.currentLevel === levels.currentLevel &&
    state.waterLevels?.refillLevel === levels.refillLevel
  ) {
    return;
  }
  state = { ...state, waterLevels: levels };
  emit();
}

export function pushTimeToReady(next: TimeToReadyFrame) {
  window.clearTimeout(timeToReadyExpiry);
  timeToReadyExpiry = window.setTimeout(() => {
    if (state.timeToReady === null) return;
    state = { ...state, timeToReady: null };
    emit();
  }, 10_000);
  state = { ...state, timeToReady: steadyFrame(state.timeToReady, next) };
  emit();
}

export function resetTelemetryStore() {
  stopTimer();
  window.clearTimeout(timeToReadyExpiry);
  timeToReadyExpiry = undefined;
  traceStartedAt = null;
  traceLastAt = -Infinity;
  state = initialState();
  emit();
}

export function useTelemetrySelector<T>(
  selector: (telemetry: TelemetryState) => T,
  equals: (a: T, b: T) => boolean = Object.is,
): T {
  const cache = useRef<{ initialized: boolean; value: T }>({
    initialized: false,
    value: undefined as T,
  });

  const read = () => {
    const next = selector(getSnapshot());
    if (cache.current.initialized && equals(cache.current.value, next)) {
      return cache.current.value;
    }
    cache.current = { initialized: true, value: next };
    return next;
  };

  return useSyncExternalStore(subscribe, read, () => selector(getSnapshot()));
}

export function useWaterFromStore(tankFullMm: number): WaterInfo | null {
  const levels = useTelemetrySelector((s) => s.waterLevels);
  return waterInfo(levels, tankFullMm);
}

/** Mounted once in App so socket frame updates and open/close states never re-render App directly. */
export const TelemetryBridge = memo(function TelemetryBridge() {
  const { state: machineSocket } = useJsonChannel<MachineSnapshot>(
    "/machine/snapshot",
    pushMachineSnapshot,
  );
  const { state: scaleSocket } = useJsonChannel<ScaleFrame>(
    "/scale/snapshot",
    pushScaleFrame,
  );
  useJsonChannel<WaterLevels>("/machine/waterLevels", pushWaterLevels);
  useJsonChannel<TimeToReadyFrame>(
    "/plugins/time-to-ready.reaplugin/timeToReady",
    pushTimeToReady,
  );

  useEffect(() => {
    setMachineSocketStatus(machineSocket);
  }, [machineSocket]);

  useEffect(() => {
    setScaleSocketStatus(scaleSocket);
  }, [scaleSocket]);

  useEffect(
    () => () => {
      stopTimer();
      window.clearTimeout(timeToReadyExpiry);
      timeToReadyExpiry = undefined;
    },
    [],
  );

  return null;
});
