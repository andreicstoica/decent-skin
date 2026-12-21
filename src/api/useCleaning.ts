import { useCallback, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { restUrl } from "./gateway";
import { writeWorkflow } from "./useWorkflow";
import { deleteSkinStoreKey, readSkinStoreKey, writeSkinStoreKey } from "./skinStore";
import { isCleaningProfile, resolveCleaningProfile, type CleaningProfileRecord, type CleaningStep } from "./cleaningPlan";
import { cleaningIoFlags, type CleaningIoState, type SavedProfile } from "./cleaningMachine";

/**
 * Loads Decent's "Cleaning/Forward Flush x5" profile exactly as shipped,
 * and restores the espresso profile that was active before it.
 */

interface WorkflowSnapshot {
  profile?: SavedProfile | null;
}

// The espresso profile to put back, kept in the skin store so a reload or a
// closed wizard cannot lose it.
const restoreKey = ["cleaning-restore"] as const;

async function readPendingRestore(): Promise<SavedProfile | null> {
  const saved = await readSkinStoreKey("cleaning-restore");
  if (saved === undefined) return null;
  const body = saved as { profile?: SavedProfile | null } | null;
  return body?.profile ?? null;
}

async function savePendingRestore(profile: SavedProfile) {
  await writeSkinStoreKey("cleaning-restore", { profile });
}

async function clearPendingRestore() {
  await deleteSkinStoreKey("cleaning-restore");
}

/**
 * Decaid answers the workflow PUT before the DE1 has the profile and uploads it
 * in the background. Send the merged profile it returns to the machine
 * endpoint, which waits for the device write, so the wizard only moves on once
 * the machine holds it.
 */
async function loadOnMachine(profile: SavedProfile) {
  const merged = (await writeWorkflow({ profile })).profile ?? profile;
  const push = await fetch(restUrl("/machine/profile"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(merged),
  });
  if (!push.ok) throw new Error(`Machine did not take the profile (${push.status})`);
  return merged;
}

/** A profile saved by an unfinished cleaning run, or null. */
export function usePendingCleaningRestore() {
  return useQuery({ queryKey: restoreKey, queryFn: readPendingRestore });
}

export interface UseCleaning {
  steps: CleaningStep[];
  /** Load the cleaning profile; resolves true once it is on the machine. */
  load: () => Promise<boolean>;
  /** Restore the profile remembered before loading; resolves true on success. */
  restore: () => Promise<boolean>;
  loading: boolean;
  restoring: boolean;
  loadError: string | null;
  restoreError: string | null;
  /** The cleaning profile could not be resolved from `/profiles`. */
  noProfile: boolean;
  /** True once the cleaning profile is loaded and has not yet been restored. */
  loaded: boolean;
}

export function useCleaning(): UseCleaning {
  const client = useQueryClient();
  const [io, setIo] = useState<CleaningIoState>({ kind: "idle" });
  const [steps, setSteps] = useState<CleaningStep[]>([]);
  const inFlight = useRef(false);
  // The espresso profile that was active before the cleaning profile loaded.
  const original = useRef<SavedProfile | null>(null);

  const load = useCallback(async (): Promise<boolean> => {
    if (inFlight.current) return false;
    inFlight.current = true;
    let sent = false;
    setIo({ kind: "loading", restoreProfile: original.current, sent: false });
    try {
      const res = await fetch(restUrl("/profiles"));
      if (!res.ok) throw new Error(`Gateway returned ${res.status}`);
      const body = (await res.json()) as CleaningProfileRecord[] | { items?: CleaningProfileRecord[] };
      const records = Array.isArray(body) ? body : (body.items ?? []);

      const record = resolveCleaningProfile(records);
      if (!record) {
        setIo({ kind: "missing-profile" });
        return false;
      }

      // Save the loaded espresso profile before overwriting it. Only when the
      // machine still holds a cleaning profile (an interrupted run) is the
      // earlier saved profile kept; otherwise it is stale and the user's
      // current choice wins. Without a profile to restore, do not load.
      const workflowRes = await fetch(restUrl("/workflow"));
      if (!workflowRes.ok) throw new Error(`Gateway returned ${workflowRes.status}`);
      const current = ((await workflowRes.json()) as WorkflowSnapshot).profile;
      const saved = isCleaningProfile(current) ? await readPendingRestore() : current ?? null;
      if (!saved) throw new Error("No espresso profile to restore");
      if (saved === current) await savePendingRestore(saved);
      original.current = saved;
      void client.invalidateQueries({ queryKey: restoreKey });

      // Loaded from the moment the write is sent: if its response is lost,
      // Cancel must still restore.
      sent = true;
      setIo({ kind: "loading", restoreProfile: saved, sent: true });
      const uploaded = await loadOnMachine(record.profile);
      setSteps("steps" in uploaded && Array.isArray(uploaded.steps) ? uploaded.steps : []);
      setIo({ kind: "loaded", restoreProfile: saved });
      client.invalidateQueries({ queryKey: ["workflow"] });
      return true;
    } catch (error) {
      setIo({
        kind: "load-failed",
        message: error instanceof Error ? error.message : String(error),
        restoreProfile: original.current,
        loaded: sent,
      });
      return false;
    } finally {
      inFlight.current = false;
    }
  }, [client]);

  const restore = useCallback(async (): Promise<boolean> => {
    if (inFlight.current) return false;
    inFlight.current = true;
    setIo({ kind: "restoring", restoreProfile: original.current });
    try {
      const profile = original.current ?? (await readPendingRestore());
      if (profile) await loadOnMachine(profile);
      await clearPendingRestore();
      original.current = null;
      setIo({ kind: "idle" });
      void client.invalidateQueries({ queryKey: ["workflow"] });
      void client.invalidateQueries({ queryKey: restoreKey });
      return true;
    } catch (error) {
      setIo({
        kind: "restore-failed",
        message: error instanceof Error ? error.message : String(error),
        restoreProfile: original.current,
      });
      return false;
    } finally {
      inFlight.current = false;
    }
  }, [client]);

  return { load, restore, steps, ...cleaningIoFlags(io) };
}
