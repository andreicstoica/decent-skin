import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { restUrl } from "./gateway";
import { EXTRACTING, type MachineSnapshot, type ShotStateEvent } from "./types";
import { useJsonChannel } from "./useJsonSocket";
import { shouldDiscardShot, storedShotSeconds } from "./shotDiscard";
import { abortMessage } from "./machineMessages";
import type { ShotDetail } from "./useShots";

export const RECORD_RETRY_MS = [300, 700, 1500];

/**
 * The stored shot, "missing" when Decaid answers 404 after the retries, or
 * "unknown" when the gateway fails some other way (the shot is then kept).
 */
async function readStoredShot(id: string, delays = RECORD_RETRY_MS): Promise<ShotDetail | "missing" | "unknown"> {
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
export function useShotFinishedTracking(extracting: boolean, minShotSeconds = 5) {
  const [finishedId, setFinishedId] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);
  const blockedTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(blockedTimer.current), []);
  const client = useQueryClient();
  const startedAt = useRef<number | null>(null);
  const lastHandledId = useRef<string | null>(null);
  const sawSequencerShot = useRef(false);

  const finish = useCallback(
    async (id: string) => {
      // Decaid sends `finished` with an id for every pull, including cleaning
      // pulls it never saves, and may save a real shot just after the event.
      // Only a stored record is rated; one that never appears is ignored.
      const record = await readStoredShot(id);
      if (record === "missing") return;
      const duration = record === "unknown" ? null : storedShotSeconds(record.measurements);
      if (duration === null || !shouldDiscardShot(duration, minShotSeconds)) {
        if (record !== "unknown") void client.invalidateQueries({ queryKey: ["shots", "horizon"] });
        setFinishedId(id);
        return;
      }
      try {
        const res = await fetch(restUrl(`/shots/${encodeURIComponent(id)}`), { method: "DELETE" });
        if (!res.ok) throw new Error(`Gateway returned ${res.status}`);
      } catch {
        // The shot is still logged, so let it be rated like any other.
        setFinishedId(id);
        return;
      }
      void client.invalidateQueries({ queryKey: ["shots"] });
    },
    [minShotSeconds, client],
  );
  // The fallback timer reads the latest callback, so a settings change while it
  // waits does not cancel the lookup.
  const finishLatest = useEffectEvent(finish);

  useJsonChannel<ShotStateEvent>("/machine/shotState", (ev) => {
    const reason = ev.decision?.kind === "abort" ? abortMessage(ev.decision.reason) : null;
    if (reason) {
      setBlocked(reason);
      window.clearTimeout(blockedTimer.current);
      blockedTimer.current = window.setTimeout(() => setBlocked(null), 8_000);
    }
    if (ev.state === "pouring" || ev.state === "stopping") {
      sawSequencerShot.current = true;
    } else if (ev.state === "idle" || ev.decision?.kind === "abort") {
      sawSequencerShot.current = false;
    }
    const done =
      ev.state === "finished" ||
      ev.decision?.kind === "finalize";
    if (done && ev.shotId && ev.shotId !== lastHandledId.current) {
      lastHandledId.current = ev.shotId;
      sawSequencerShot.current = false;
      startedAt.current = null;
      void finish(ev.shotId);
    }
  }, (open) => {
    if (!open) sawSequencerShot.current = false;
  });

  // The latest stored shot when this extraction began. Afterwards only a
  // different record can belong to it; a cleaning pull saves none, so the
  // latest id stays the same and nothing is rated. No clocks are compared.
  const latestBefore = useRef<Promise<string | null | undefined> | null>(null);

  useEffect(() => {
    if (extracting) {
      if (startedAt.current === null) {
        startedAt.current = Date.now();
        latestBefore.current = readLatestId();
      }
      return;
    }

    const began = startedAt.current;
    const before = latestBefore.current;
    startedAt.current = null;
    latestBefore.current = null;
    // The sequencer reports its own shots; without an observed start there is
    // nothing to look up.
    if (began === null || before === null || sawSequencerShot.current) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const previous = await before;
      const latest = await readLatestId();
      // Without the earlier id there is no safe way to tell which shot is new.
      if (cancelled || previous === undefined || !latest || latest === previous || latest === lastHandledId.current) return;
      lastHandledId.current = latest;
      void finishLatest(latest);
    }, 1200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [extracting]);

  return { finishedId, dismiss: () => setFinishedId(null), blocked };
}

export function useShotFinished(snapshot: MachineSnapshot | null, minShotSeconds = 5) {
  const extracting = !!snapshot && EXTRACTING.has(snapshot.state.substate);
  return useShotFinishedTracking(extracting, minShotSeconds);
}
