import { useCallback, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { restUrl } from "./gateway";
import { fiveSecondCycle, isCleaningProfile, resolveCleaningProfile, type CleaningProfileRecord } from "./cleaningPlan";

/**
 * Loads Decaid's "Cleaning/Forward Flush x5" profile shortened to 5 sec steps,
 * and restores the espresso profile that was active before it.
 */

type SavedProfile = { title?: string; beverage_type?: string };

interface WorkflowSnapshot {
  profile?: SavedProfile | null;
}

// The espresso profile to put back, kept in the skin store so a reload or a
// closed wizard cannot lose it.
const restoreUrl = restUrl("/store/decent-skin/cleaning-restore");
const restoreKey = ["cleaning-restore"] as const;

async function readPendingRestore(): Promise<SavedProfile | null> {
  const res = await fetch(restoreUrl);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Gateway returned ${res.status}`);
  const body = (await res.json()) as { profile?: SavedProfile | null } | null;
  return body?.profile ?? null;
}

async function savePendingRestore(profile: SavedProfile) {
  const res = await fetch(restoreUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ profile }),
  });
  if (!res.ok) throw new Error(`Gateway returned ${res.status}`);
}

async function clearPendingRestore() {
  const res = await fetch(restoreUrl, { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw new Error(`Gateway returned ${res.status}`);
}

/**
 * Decaid answers the workflow PUT before the DE1 has the profile and uploads it
 * in the background. Send the merged profile it returns to the machine
 * endpoint, which waits for the device write, so the wizard only moves on once
 * the machine holds it.
 */
async function loadOnMachine(profile: SavedProfile) {
  const put = await fetch(restUrl("/workflow"), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ profile }),
  });
  if (!put.ok) throw new Error(`Gateway returned ${put.status}`);
  const merged = ((await put.json()) as WorkflowSnapshot).profile ?? profile;
  const push = await fetch(restUrl("/machine/profile"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(merged),
  });
  if (!push.ok) throw new Error(`Machine did not take the profile (${push.status})`);
}

/** A profile saved by an unfinished cleaning run, or null. */
export function usePendingCleaningRestore() {
  return useQuery({ queryKey: restoreKey, queryFn: readPendingRestore });
}

export interface UseCleaning {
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
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [noProfile, setNoProfile] = useState(false);
  // The espresso profile that was active before the cleaning profile loaded.
  const original = useRef<SavedProfile | null>(null);

  const load = useCallback(async (): Promise<boolean> => {
    setLoading(true);
    setLoadError(null);
    setNoProfile(false);
    try {
      const res = await fetch(restUrl("/profiles"));
      if (!res.ok) throw new Error(`Gateway returned ${res.status}`);
      const body = (await res.json()) as CleaningProfileRecord[] | { items?: CleaningProfileRecord[] };
      const records = Array.isArray(body) ? body : (body.items ?? []);

      const record = resolveCleaningProfile(records);
      if (!record) {
        setNoProfile(true);
        return false;
      }

      // Save the espresso profile before overwriting it. An earlier unfinished run
      // keeps its saved profile; a cleaning profile is never saved. Without a
      // saved profile there is nothing to restore, so do not load.
      let saved = await readPendingRestore();
      if (!saved) {
        const workflowRes = await fetch(restUrl("/workflow"));
        if (!workflowRes.ok) throw new Error(`Gateway returned ${workflowRes.status}`);
        const workflow = (await workflowRes.json()) as WorkflowSnapshot;
        if (!workflow.profile || isCleaningProfile(workflow.profile)) throw new Error("No espresso profile to restore");
        await savePendingRestore(workflow.profile);
        saved = workflow.profile;
      }
      original.current = saved;
      void client.invalidateQueries({ queryKey: restoreKey });

      // Loaded from the moment the write is sent: if its response is lost,
      // Cancel must still restore.
      setLoaded(true);
      await loadOnMachine(fiveSecondCycle(record.profile));
      client.invalidateQueries({ queryKey: ["workflow"] });
      return true;
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : String(error));
      return false;
    } finally {
      setLoading(false);
    }
  }, [client]);

  const restore = useCallback(async (): Promise<boolean> => {
    setRestoring(true);
    setRestoreError(null);
    try {
      const profile = original.current ?? (await readPendingRestore());
      if (profile) await loadOnMachine(profile);
      await clearPendingRestore();
      original.current = null;
      setLoaded(false);
      void client.invalidateQueries({ queryKey: ["workflow"] });
      void client.invalidateQueries({ queryKey: restoreKey });
      return true;
    } catch (error) {
      setRestoreError(error instanceof Error ? error.message : String(error));
      return false;
    } finally {
      setRestoring(false);
    }
  }, [client]);

  return { load, restore, loading, restoring, loadError, restoreError, noProfile, loaded };
}
