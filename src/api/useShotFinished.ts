import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { restUrl } from "./gateway";
import { EXTRACTING, type MachineSnapshot, type ShotStateEvent } from "./types";
import { useJsonSocket } from "./useJsonSocket";
import { shouldDiscardShot, storedShotSeconds } from "./shotDiscard";
import type { ShotDetail } from "./useShots";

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
export function useShotFinished(snapshot: MachineSnapshot | null, minShotSeconds = 5) {
  const [finishedId, setFinishedId] = useState<string | null>(null);
  const client = useQueryClient();
  const startedAt = useRef<number | null>(null);
  const lastHandledId = useRef<string | null>(null);
  const sawSequencerShot = useRef(false);

  const finish = useCallback(
    async (id: string) => {
      let duration: number | null = null;
      if (minShotSeconds > 0) {
        try {
          const res = await fetch(restUrl(`/shots/${encodeURIComponent(id)}`));
          if (res.ok) duration = storedShotSeconds(((await res.json()) as ShotDetail).measurements);
        } catch {
          // Unknown length: keep the shot.
        }
      }
      if (duration === null || !shouldDiscardShot(duration, minShotSeconds)) {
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

  useJsonSocket<ShotStateEvent>("/machine/shotState", (ev) => {
    if (ev.state === "pouring" || ev.state === "stopping") {
      sawSequencerShot.current = true;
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
  });

  const extracting = !!snapshot && EXTRACTING.has(snapshot.state.substate);
  // Gateway time, so the guard below compares two gateway clocks; a phone's
  // own clock can be off by more than the guard's margin.
  const snapshotTime = snapshot ? Date.parse(snapshot.timestamp) : Number.NaN;
  const extractionStart = useEffectEvent(() => (Number.isFinite(snapshotTime) ? snapshotTime : Date.now()));

  useEffect(() => {
    if (extracting) {
      startedAt.current ??= extractionStart();
      return;
    }

    const began = startedAt.current;
    startedAt.current = null;
    // The sequencer reports its own shots; without an observed start there is
    // nothing to look up.
    if (began === null || sawSequencerShot.current) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(restUrl("/shots/latest"));
        if (!res.ok) return;
        const shot = (await res.json()) as { id?: string; timestamp?: string } | null;
        if (cancelled || !shot?.id || shot.id === lastHandledId.current) return;
        // Reject a record that predates this extraction: a cleaning pull has no
        // shot record, so `/shots/latest` would otherwise return an older shot.
        const ts = shot.timestamp ? Date.parse(shot.timestamp) : Number.NaN;
        if (!Number.isFinite(ts) || ts < began - 5000) return;
        lastHandledId.current = shot.id;
        void finishLatest(shot.id);
      } catch {
        // Recoverable from the Shots tab.
      }
    }, 1200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [extracting]);

  return { finishedId, dismiss: () => setFinishedId(null) };
}
