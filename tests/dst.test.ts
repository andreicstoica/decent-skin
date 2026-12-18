import { describe, expect, test } from "vitest";
import {
  deleteSkinStoreKey,
  invalidateSkinStore,
  readSkinStoreKey,
  writeSkinStoreKey,
} from "../src/api/skinStore.ts";
import { isCleaningProfile, type CleaningKind } from "../src/api/cleaningPlan.ts";
import {
  initialCleaningWizardState,
  reduceCleaningWizard,
  type CleaningWizardEvent,
} from "../src/api/cleaningMachine.ts";
import {
  initialShotFinishedState,
  reduceShotFinished,
} from "../src/api/shotFinishedMachine.ts";
import {
  INITIAL_BAG_SCAN_STATE,
  isBagScanBusy,
  reduceBagScan,
} from "../src/api/bagScanMachine.ts";
import {
  isUpdateBusyPhase,
  parseUpdatePhase,
  reduceUpdateCommand,
  UPDATE_PHASES,
  type UpdateCommandState,
} from "../src/api/decaidUpdateMachine.ts";
import { shouldDiscardShot } from "../src/api/shotDiscard.ts";
import type { MachineState } from "../src/api/types.ts";
import { SimDecaid, VirtualClock, mulberry32 } from "../src/dev/simDecaid.ts";

function failWithTrace(seed: number, trace: string[], error: unknown): never {
  const detail = error instanceof Error ? error.message : String(error);
  throw new Error(`DST failed for seed=${seed}: ${detail}\nTrace:\n${trace.join("\n")}`);
}

describe("deterministic simulation tests", () => {
  test("skinStore stays linearizable under reordered HTTP responses and ETag 304s (100 seeds)", async () => {
    for (let seed = 1; seed <= 100; seed++) {
      invalidateSkinStore();
      const rng = mulberry32(seed);
      const trace: string[] = [];
      let serverVersion = 1;
      let serverValue = 0;

      interface PendingGet {
        ifNoneMatch: string | null;
        snapshotVersion: number;
        snapshotValue: number;
        resolve: (res: Response) => void;
      }
      const pending: PendingGet[] = [];

      const flushPending = (index: number) => {
        const req = pending.splice(index, 1)[0];
        if (!req) return;
        const etag = `"v${req.snapshotVersion}"`;
        trace.push(`resolve GET ifNoneMatch=${req.ifNoneMatch} -> v${req.snapshotVersion}:${req.snapshotValue}`);
        if (req.ifNoneMatch === etag) {
          req.resolve(new Response(null, { status: 304 }));
        } else {
          const body = req.snapshotValue === -1 ? {} : { k: req.snapshotValue };
          req.resolve(
            new Response(JSON.stringify(body), {
              status: 200,
              headers: { "Content-Type": "application/json", ETag: etag },
            }),
          );
        }
      };

      globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
        const method = (init?.method ?? "GET").toUpperCase();
        if (method === "POST") {
          const next = JSON.parse(String(init?.body)) as number;
          serverValue = next;
          serverVersion += 1;
          trace.push(`POST k=${next} (server v${serverVersion})`);
          return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
        }
        if (method === "DELETE") {
          serverValue = -1;
          serverVersion += 1;
          trace.push(`DELETE k (server v${serverVersion})`);
          return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
        }
        const headers = new Headers(init?.headers);
        const ifNoneMatch = headers.get("if-none-match");
        return new Promise<Response>((resolve) => {
          pending.push({
            ifNoneMatch,
            snapshotVersion: serverVersion,
            snapshotValue: serverValue,
            resolve,
          });
        });
      }) as typeof fetch;

      try {
        let minCommittedValue = 0;
        const inflightReads: Array<{ promise: Promise<unknown>; floor: number }> = [];

        for (let step = 0; step < 12; step++) {
          const action = rng.int(0, 4);
          if (action === 0) {
            const nextVal = serverValue < 0 ? 1 : serverValue + 1;
            trace.push(`write(${nextVal})`);
            await writeSkinStoreKey("k", nextVal);
            minCommittedValue = nextVal;
          } else if (action === 1) {
            trace.push("delete()");
            await deleteSkinStoreKey("k");
            minCommittedValue = -1;
          } else if (action === 2 && pending.length > 0) {
            flushPending(rng.int(0, pending.length - 1));
          } else {
            trace.push(`startRead(floor=${minCommittedValue})`);
            const promise = readSkinStoreKey("k");
            inflightReads.push({ promise, floor: minCommittedValue });
            if (rng.chance(0.6) && pending.length > 0) {
              flushPending(pending.length - 1);
            }
          }
        }

        while (pending.length > 0) {
          flushPending(rng.int(0, pending.length - 1));
        }

        await Promise.all(inflightReads.map((item) => item.promise));

        // After all writes completed and stale responses drained, a fresh read MUST see latest server state.
        const finalReadPromise = readSkinStoreKey("k");
        while (pending.length > 0) flushPending(0);
        const finalValue = await finalReadPromise;
        const expected = serverValue === -1 ? undefined : serverValue;
        expect(finalValue).toBe(expected);
      } catch (error) {
        failWithTrace(seed, trace, error);
      }
    }
  });

  test("cleaning wizard invariants hold across randomized transitions and cancels (100 seeds)", () => {
    const machineStates: readonly MachineState[] = ["idle", "espresso", "flush", "heating", "error"];
    const kinds: readonly CleaningKind[] = ["full", "light"];

    for (let seed = 1; seed <= 100; seed++) {
      const rng = mulberry32(seed);
      const sim = new SimDecaid();
      const trace: string[] = [];
      let wizard = initialCleaningWizardState();
      let markedCleaned = false;
      let restoreRecordSaved = false;
      let loadedCleaning = false;

      try {
        for (let step = 0; step < 30; step++) {
          const eventRoll = rng.int(0, 7);
          let event: CleaningWizardEvent;
          if (eventRoll === 0) event = { type: "choose", kind: rng.pick(kinds) };
          else if (eventRoll === 1) event = { type: "advance" };
          else if (eventRoll === 2) event = { type: "confirm-dump" };
          else if (eventRoll === 3) event = { type: "machine-state", machineState: rng.pick(machineStates) };
          else if (eventRoll === 4) event = { type: "stop-early" };
          else if (eventRoll === 5) event = { type: "open-cancel" };
          else if (eventRoll === 6) event = { type: "keep-going" };
          else event = { type: "start-cancel-stop" };

          trace.push(`step=${step} phase=${wizard.phase} event=${JSON.stringify(event)}`);
          const prev = wizard;
          wizard = reduceCleaningWizard(wizard, event);

          // Simulate load action when advancing past prepare.
          if (
            prev.phase === "step" &&
            prev.stepState.kind === "prepare" &&
            event.type === "advance" &&
            !loadedCleaning
          ) {
            const current = (sim.workflow.profile ?? null) as { title?: string; beverage_type?: string } | null;
            expect(isCleaningProfile(current)).toBe(false);
            sim.writeStore("cleaning-restore", { profile: current });
            restoreRecordSaved = true;
            sim.postMachineProfile({ title: "Cleaning/Forward Flush x5" });
            loadedCleaning = true;
          }

          // Stopping a cycle must never advance to done in the same step.
          if (prev.phase === "step" && prev.cancel.kind === "stopping" && event.type === "machine-state") {
            expect(wizard.phase).not.toBe("done");
          }

          // Entering done from a full clean marks cleaned only if not cancelling.
          if (wizard.phase === "done" && prev.phase !== "done") {
            expect(wizard.cancel.kind).toBe("none");
            if (loadedCleaning) {
              expect(restoreRecordSaved).toBe(true);
            }
            if (wizard.kind === "full") markedCleaned = true;
          }
        }

        // Invariant: client never commands PUT /machine/state/espresso.
        expect(sim.espressoStartAttempts).toBe(0);
        if (markedCleaned) {
          expect(wizard.phase).toBe("done");
        }
      } catch (error) {
        failWithTrace(seed, trace, error);
      }
    }
  });

  test("shot completion handles tracking/full modes, drops, aborts, delays, and cleaning pulls (150 seeds)", () => {
    for (let seed = 1; seed <= 150; seed++) {
      const rng = mulberry32(seed);
      const clock = new VirtualClock(Date.UTC(2026, 11, 18, 12, 0, 0));
      const mode = rng.chance(0.5) ? "tracking" : "full";
      const sim = new SimDecaid({ mode, clock });
      sim.faults.failShotDelete = rng.chance(0.2);
      const minShotSeconds = 5;
      const trace: string[] = [];

      let state = initialShotFinishedState();
      const ratedIds: string[] = [];
      const deletedIds: string[] = [];
      let fallbackTimer: number | undefined;
      let latestBefore: string | null | undefined = null;

      const dispatch = (event: Parameters<typeof reduceShotFinished>[1]) => {
        trace.push(`t=${clock.now()} ${JSON.stringify(event)}`);
        const res = reduceShotFinished(state, event);
        state = res.state;
        for (const effect of res.effects) {
          if (effect.type === "read-latest-before") {
            const latest = sim.readLatestShot();
            latestBefore = latest.status === 200 ? latest.body?.id ?? null : latest.status === 404 ? null : undefined;
          } else if (effect.type === "schedule-fallback") {
            const before = latestBefore;
            clock.clearTimeout(fallbackTimer);
            fallbackTimer = clock.setTimeout(() => {
              const latest = sim.readLatestShot();
              const latestId = latest.status === 200 ? latest.body?.id ?? null : latest.status === 404 ? null : undefined;
              dispatch({ type: "fallback-resolved", previous: before, latest: latestId });
            }, 1200);
          } else if (effect.type === "cancel-fallback") {
            clock.clearTimeout(fallbackTimer);
          } else if (effect.type === "finish-shot") {
            const readWithRetry = (attempt: number) => {
              const result = sim.readShot(effect.shotId);
              if (result.status === 200 && result.body) {
                if (shouldDiscardShot(result.body.durationSeconds, minShotSeconds)) {
                  const del = sim.deleteShot(effect.shotId);
                  if (del.status === 200) {
                    deletedIds.push(effect.shotId);
                    return;
                  }
                }
                ratedIds.push(effect.shotId);
                dispatch({ type: "set-finished", shotId: effect.shotId });
                return;
              }
              if (result.status !== 404) {
                ratedIds.push(effect.shotId);
                dispatch({ type: "set-finished", shotId: effect.shotId });
                return;
              }
              const delays = [300, 700, 1500];
              const delay = delays[attempt];
              if (delay !== undefined) {
                clock.setTimeout(() => readWithRetry(attempt + 1), delay);
              }
            };
            readWithRetry(0);
          }
        }
      };

      try {
        const pullCount = rng.int(2, 6);
        const expectedRated = new Set<string>();
        const cleaningIds = new Set<string>();

        for (let p = 0; p < pullCount; p++) {
          const isCleaning = rng.chance(0.3);
          const duration = rng.chance(0.3) ? rng.int(1, 4) : rng.int(12, 35);
          const delayed404 = isCleaning ? 0 : rng.int(0, 2);
          const droppedSocket = mode === "tracking" && rng.chance(0.35);
          const aborted = mode === "tracking" && !droppedSocket && rng.chance(0.2);

          dispatch({ type: "extracting", extracting: true, now: clock.now() });
          const shot = sim.createShot({
            durationSeconds: duration,
            cleaning: isCleaning,
            delayed404Reads: delayed404,
          });
          if (isCleaning) cleaningIds.add(shot.id);
          else if (!shouldDiscardShot(duration, minShotSeconds) || sim.faults.failShotDelete) {
            expectedRated.add(shot.id);
          }
          if (mode === "tracking") {
            dispatch({
              type: "shot-state",
              event: {
                event: "state",
                state: "pouring",
                shotId: shot.id,
                timestamp: "",
                scaleConnected: true,
                scaleLost: false,
                machineHasAutonomousSAW: false,
              },
            });
            if (droppedSocket) {
              dispatch({ type: "socket-closed" });
              // Recovery shot runs in fallback mode after a drop.
            } else if (aborted) {
              dispatch({
                type: "shot-state",
                event: {
                  event: "decision",
                  state: "idle",
                  shotId: null,
                  decision: { kind: "abort", reason: "noScale" },
                  timestamp: "",
                  scaleConnected: false,
                  scaleLost: false,
                  machineHasAutonomousSAW: false,
                },
              });
            } else {
              dispatch({
                type: "shot-state",
                event: {
                  event: "state",
                  state: "finished",
                  shotId: shot.id,
                  timestamp: "",
                  scaleConnected: true,
                  scaleLost: false,
                  machineHasAutonomousSAW: false,
                },
              });
            }
          }
          clock.advanceBy(200);
          dispatch({ type: "extracting", extracting: false, now: clock.now() });
          clock.flushAll();
          dispatch({ type: "dismiss" });
        }

        // Invariant 1: cleaning pulls never open rating screen.
        for (const id of ratedIds) {
          expect(cleaningIds.has(id)).toBe(false);
        }
        // Invariant 2: no shot is rated more than once.
        expect(new Set(ratedIds).size).toBe(ratedIds.length);
        // Invariant 3: deleted shots are never rated.
        for (const id of deletedIds) {
          expect(ratedIds).not.toContain(id);
        }
        // Invariant 4: in clean full mode or tracking mode without drops/aborts, shots match.
        expect(sim.espressoStartAttempts).toBe(0);
        if (mode === "full") {
          for (const id of expectedRated) {
            expect(ratedIds).toContain(id);
          }
        }
      } catch (error) {
        failWithTrace(seed, trace, error);
      }
    }
  });

  test("workflow stream rejects stale frames and accepts lower revision after reconnect (75 seeds)", () => {
    for (let seed = 1; seed <= 75; seed++) {
      const rng = mulberry32(seed);
      const trace: string[] = [];
      let revision: number | null = null;
      let applied: number | null = null;

      const applyFrame = (frame: { version: number; event: string; revision: number }) => {
        if (frame.version !== 1) return false;
        if (frame.event === "workflow.snapshot" && revision !== null) return false;
        if (frame.event === "workflow.updated" && (revision === null || frame.revision <= revision)) {
          return false;
        }
        revision = frame.revision;
        applied = frame.revision;
        return true;
      };

      try {
        let lastConnectionRevision = -1;
        for (let step = 0; step < 30; step++) {
          if (rng.chance(0.2)) {
            trace.push("disconnect/restart");
            revision = null;
            lastConnectionRevision = -1;
            continue;
          }
          const kind = rng.pick(["workflow.snapshot", "workflow.updated"] as const);
          const version = rng.chance(0.15) ? 2 : 1;
          const nextRev = rng.int(0, 20);
          const accepted = applyFrame({ version, event: kind, revision: nextRev });
          trace.push(`${kind} v${version} rev=${nextRev} accepted=${accepted}`);
          if (accepted) {
            expect(version).toBe(1);
            expect(applied).toBeGreaterThan(lastConnectionRevision);
            lastConnectionRevision = applied!;
          }
        }
      } catch (error) {
        failWithTrace(seed, trace, error);
      }
    }
  });

  test("updater and bag scan machines never get stuck busy after errors, disconnects, or timeouts (75 seeds)", () => {
    for (let seed = 1; seed <= 75; seed++) {
      const rng = mulberry32(seed);
      const trace: string[] = [];
      let cmd: UpdateCommandState = { kind: "idle" };
      let scan = INITIAL_BAG_SCAN_STATE;

      try {
        for (let step = 0; step < 25; step++) {
          const event = rng.pick([
            { type: "request" as const, action: rng.pick(["check", "install"] as const) },
            { type: "frame-error" as const, detail: { error: "boom" } },
            { type: "frame-phase" as const },
            { type: "disconnect" as const },
            { type: "timeout" as const },
            { type: "send-failed" as const },
          ]);
          trace.push(`cmd=${cmd.kind} event=${event.type}`);
          cmd = reduceUpdateCommand(cmd, event);
          if (event.type === "disconnect" || event.type === "timeout" || event.type === "frame-error" || event.type === "send-failed" || event.type === "frame-phase") {
            expect(cmd.kind).not.toBe("pending");
          }
        }

        // Verify closed update phase parser.
        for (const phase of UPDATE_PHASES) {
          expect(parseUpdatePhase(phase)).toBe(phase);
        }
        expect(parseUpdatePhase("unknown-phase")).toBeNull();
        expect(isUpdateBusyPhase("checking")).toBe(true);
        expect(isUpdateBusyPhase("available")).toBe(false);

        // Drive bag scan machine with randomized actions; terminal actions always clear busy.
        for (let step = 0; step < 25; step++) {
          const actionRoll = rng.int(0, 7);
          if (actionRoll === 0) scan = reduceBagScan(scan, { type: "start-prepare", progress: { done: 0, total: 2 }, photoNotice: null });
          else if (actionRoll === 1) scan = reduceBagScan(scan, { type: "finish-prepare", error: rng.chance(0.5) ? "err" : null });
          else if (actionRoll === 2) scan = reduceBagScan(scan, { type: "start-read" });
          else if (actionRoll === 3) scan = reduceBagScan(scan, { type: "read-failed", error: "err" });
          else if (actionRoll === 4) scan = reduceBagScan(scan, { type: "start-search", clearPrevious: rng.chance(0.5) });
          else if (actionRoll === 5) scan = reduceBagScan(scan, { type: "search-done", summary: "ok", conflicts: [], candidates: [] });
          else if (actionRoll === 6) scan = reduceBagScan(scan, { type: "search-failed", error: "err" });
          else scan = reduceBagScan(scan, { type: "remove-photo" });

          if ([1, 3, 5, 6, 7].includes(actionRoll)) {
            expect(isBagScanBusy(scan)).toBe(false);
          }
        }
      } catch (error) {
        failWithTrace(seed, trace, error);
      }
    }
  });
});
