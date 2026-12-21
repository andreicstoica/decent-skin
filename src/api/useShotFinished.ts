import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { restUrl } from "./gateway";
import { EXTRACTING, type MachineSnapshot, type ShotStateEvent } from "./types";
import { useJsonChannel } from "./useJsonSocket";
import { shouldDiscardShot, storedShotSeconds } from "./shotDiscard";
import {
  initialShotFinishedState,
  reduceShotFinished,
  type ShotFinishedEffect,
  type ShotFinishedEvent,
} from "./shotFinishedMachine";
import type { ShotDetail } from "./useShots";

export const RECORD_RETRY_MS = [300, 700, 1500];

export interface ShotFinishedOptions {
  retryDelays?: number[];
  fallbackDelayMs?: number;
  blockedMs?: number;
}

/**
 * The stored shot, "missing" when Decaid answers 404 after the retries, or
 * "unknown" when the gateway fails some other way (the shot is then kept).
 */
async function readStoredShot(
  id: string,
  delays = RECORD_RETRY_MS,
): Promise<ShotDetail | "missing" | "unknown"> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(restUrl(`/shots/${encodeURIComponent(id)}`));
      if (res.ok) return (await res.json()) as ShotDetail;
      if (res.status !== 404) return "unknown";
    } catch {
      return "unknown";
    }
    if (attempt >= delays.length) return "missing";
    await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
  }
}

/** The latest stored shot id, null when there is none, undefined when the lookup failed. */
async function readLatestId(): Promise<string | null | undefined> {
  try {
    const res = await fetch(restUrl("/shots/latest"));
    if (res.status === 404) return null;
    if (!res.ok) return undefined;
    return ((await res.json()) as { id?: string } | null)?.id ?? null;
  } catch {
    return undefined;
  }
}

/**
 * Fires once per completed shot with the stored record's id.
 *
 * Primary path: Decaid's `/ws/v1/machine/shotState` emits the exact persisted
 * `shotId` when the sequencer finishes/finalizes a shot.
 *
 * Fallback path: In `full` gateway mode Decaid's sequencer stays idle, so we
 * fall back to watching `snapshot.state.substate` and reading `/shots/latest`.
 *
 * Both paths judge length from the stored record's own timestamps. A shot at or
 * under `minShotSeconds` is deleted and never rated; 0 keeps every shot. When
 * the length cannot be read, the shot is kept and rated.
 */
export function useShotFinishedTracking(
  extracting: boolean,
  minShotSeconds = 5,
  options?: ShotFinishedOptions,
) {
  const retryDelays = options?.retryDelays ?? RECORD_RETRY_MS;
  const fallbackDelayMs = options?.fallbackDelayMs ?? 1200;
  const blockedMs = options?.blockedMs ?? 8_000;

  const client = useQueryClient();
  const [view, setView] = useState(() => initialShotFinishedState());
  const stateRef = useRef(view);
  const blockedTimer = useRef<number | undefined>(undefined);
  const fallbackTimer = useRef<number | undefined>(undefined);
  const latestBefore = useRef<Promise<string | null | undefined> | null>(null);

  useEffect(
    () => () => {
      window.clearTimeout(blockedTimer.current);
      window.clearTimeout(fallbackTimer.current);
    },
    [],
  );

  const finish = useCallback(
    async (id: string) => {
      // Decaid sends `finished` with an id for every pull, including cleaning
      // pulls it never saves, and may save a real shot just after the event.
      // Only a stored record is rated; one that never appears is ignored.
      const record = await readStoredShot(id, retryDelays);
      if (record === "missing") return;
      const duration = record === "unknown" ? null : storedShotSeconds(record.measurements);
      if (duration === null || !shouldDiscardShot(duration, minShotSeconds)) {
        if (record !== "unknown") {
          void client.invalidateQueries({ queryKey: ["shots", "horizon"] });
          void client.invalidateQueries({ queryKey: ["shots", "ghost"] });
        }
        const next = reduceShotFinished(stateRef.current, { type: "set-finished", shotId: id }).state;
        stateRef.current = next;
        setView(next);
        return;
      }
      try {
        const res = await fetch(restUrl(`/shots/${encodeURIComponent(id)}`), { method: "DELETE" });
        if (!res.ok) throw new Error(`Gateway returned ${res.status}`);
      } catch {
        // The shot is still logged, so let it be rated like any other.
        const next = reduceShotFinished(stateRef.current, { type: "set-finished", shotId: id }).state;
        stateRef.current = next;
        setView(next);
        return;
      }
      void client.invalidateQueries({ queryKey: ["shots"] });
    },
    [minShotSeconds, client, retryDelays],
  );

  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  });

  const dispatchRef = useRef<(event: ShotFinishedEvent) => void>(() => {});

  const dispatch = useCallback(
    (event: ShotFinishedEvent) => {
      const { state: next, effects } = reduceShotFinished(stateRef.current, event);
      const changed =
        next.finishedId !== stateRef.current.finishedId ||
        next.blocked !== stateRef.current.blocked;
      stateRef.current = next;
      if (changed) setView(next);

      for (const effect of effects satisfies ShotFinishedEffect[]) {
        switch (effect.type) {
          case "read-latest-before":
            latestBefore.current = readLatestId();
            break;
          case "schedule-fallback": {
            const before = latestBefore.current;
            latestBefore.current = null;
            if (!before) break;
            window.clearTimeout(fallbackTimer.current);
            fallbackTimer.current = window.setTimeout(async () => {
              const previous = await before;
              const latest = await readLatestId();
              dispatchRef.current({ type: "fallback-resolved", previous, latest });
            }, fallbackDelayMs);
            break;
          }
          case "cancel-fallback":
            window.clearTimeout(fallbackTimer.current);
            latestBefore.current = null;
            break;
          case "finish-shot":
            void finishRef.current(effect.shotId);
            break;
          case "schedule-blocked-clear":
            window.clearTimeout(blockedTimer.current);
            blockedTimer.current = window.setTimeout(
              () => dispatchRef.current({ type: "clear-blocked" }),
              blockedMs,
            );
            break;
        }
      }
    },
    [blockedMs, fallbackDelayMs],
  );

  useEffect(() => {
    dispatchRef.current = dispatch;
  });

  useJsonChannel<ShotStateEvent>(
    "/machine/shotState",
    (ev) => dispatch({ type: "shot-state", event: ev }),
    (open) => {
      if (!open) dispatch({ type: "socket-closed" });
    },
  );

  useEffect(() => {
    dispatch({ type: "extracting", extracting, now: Date.now() });
  }, [extracting, dispatch]);

  return {
    finishedId: view.finishedId,
    dismiss: () => dispatch({ type: "dismiss" }),
    blocked: view.blocked,
  };
}

export function useShotFinished(
  snapshot: MachineSnapshot | null,
  minShotSeconds = 5,
  options?: ShotFinishedOptions,
) {
  const extracting = !!snapshot && EXTRACTING.has(snapshot.state.substate);
  return useShotFinishedTracking(extracting, minShotSeconds, options);
}
