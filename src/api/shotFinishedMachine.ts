import { abortMessage } from "./machineMessages";
import type { ShotStateEvent } from "./types";

export type ShotFinishedMode =
  | { kind: "idle" }
  | { kind: "sequencer-active" }
  | { kind: "fallback-extracting"; startedAt: number }
  | { kind: "fallback-waiting" };

export interface ShotFinishedState {
  mode: ShotFinishedMode;
  lastHandledId: string | null;
  finishedId: string | null;
  blocked: string | null;
}

export type ShotFinishedEvent =
  | { type: "shot-state"; event: ShotStateEvent }
  | { type: "socket-closed" }
  | { type: "extracting"; extracting: boolean; now: number }
  | {
      type: "fallback-resolved";
      previous: string | null | undefined;
      latest: string | null | undefined;
    }
  | { type: "set-finished"; shotId: string }
  | { type: "clear-blocked" }
  | { type: "dismiss" };

export type ShotFinishedEffect =
  | { type: "read-latest-before" }
  | { type: "schedule-fallback" }
  | { type: "cancel-fallback" }
  | { type: "finish-shot"; shotId: string }
  | { type: "schedule-blocked-clear" };

export function initialShotFinishedState(): ShotFinishedState {
  return {
    mode: { kind: "idle" },
    lastHandledId: null,
    finishedId: null,
    blocked: null,
  };
}

export function reduceShotFinished(
  state: ShotFinishedState,
  event: ShotFinishedEvent,
): { state: ShotFinishedState; effects: ShotFinishedEffect[] } {
  const effects: ShotFinishedEffect[] = [];

  switch (event.type) {
    case "shot-state": {
      const ev = event.event;
      let next = state;
      const reason = ev.decision?.kind === "abort" ? abortMessage(ev.decision.reason) : null;
      if (reason) {
        next = { ...next, blocked: reason };
        effects.push({ type: "schedule-blocked-clear" });
      }
      if (ev.state === "pouring" || ev.state === "stopping") {
        if (next.mode.kind === "fallback-waiting") effects.push({ type: "cancel-fallback" });
        next = { ...next, mode: { kind: "sequencer-active" } };
      } else if (ev.state === "idle" || ev.decision?.kind === "abort") {
        if (next.mode.kind === "sequencer-active") {
          next = { ...next, mode: { kind: "idle" } };
        }
      }
      const done = ev.state === "finished" || ev.decision?.kind === "finalize";
      if (done && ev.shotId && ev.shotId !== next.lastHandledId) {
        if (next.mode.kind === "fallback-waiting") effects.push({ type: "cancel-fallback" });
        next = { ...next, lastHandledId: ev.shotId, mode: { kind: "idle" } };
        effects.push({ type: "finish-shot", shotId: ev.shotId });
      }
      return { state: next, effects };
    }
    case "socket-closed":
      return {
        state: state.mode.kind === "sequencer-active" ? { ...state, mode: { kind: "idle" } } : state,
        effects,
      };
    case "extracting":
      if (event.extracting) {
        if (
          state.mode.kind === "sequencer-active" ||
          state.mode.kind === "fallback-extracting"
        ) {
          return { state, effects };
        }
        if (state.mode.kind === "fallback-waiting") effects.push({ type: "cancel-fallback" });
        effects.push({ type: "read-latest-before" });
        return {
          state: { ...state, mode: { kind: "fallback-extracting", startedAt: event.now } },
          effects,
        };
      }
      if (state.mode.kind === "fallback-extracting") {
        effects.push({ type: "schedule-fallback" });
        return { state: { ...state, mode: { kind: "fallback-waiting" } }, effects };
      }
      return { state, effects };
    case "fallback-resolved": {
      if (state.mode.kind !== "fallback-waiting") return { state, effects };
      const next: ShotFinishedState = { ...state, mode: { kind: "idle" } };
      if (
        event.previous !== undefined &&
        event.latest &&
        event.latest !== event.previous &&
        event.latest !== state.lastHandledId
      ) {
        next.lastHandledId = event.latest;
        effects.push({ type: "finish-shot", shotId: event.latest });
      }
      return { state: next, effects };
    }
    case "set-finished":
      return { state: { ...state, finishedId: event.shotId }, effects };
    case "clear-blocked":
      return { state: state.blocked === null ? state : { ...state, blocked: null }, effects };
    case "dismiss":
      return { state: state.finishedId === null ? state : { ...state, finishedId: null }, effects };
  }
}
