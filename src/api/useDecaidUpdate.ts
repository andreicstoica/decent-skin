import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { restUrl } from "./gateway";
import { useJsonSocket } from "./useJsonSocket";

/**
 * Decaid's app-update state. `GET /api/v1/update` carries `releaseNotes` and
 * `releaseUrl`; the `/ws/v1/update` stream adds `progress` and carries the
 * phase changes. `phase` is one of `idle`, `checking`, `available`,
 * `downloading`, `installing`, `error`.
 */
export interface DecaidUpdateState {
  phase?: string | null;
  currentVersion?: string | null;
  latestVersion?: string | null;
  releaseNotes?: string | null;
  releaseUrl?: string | null;
  installable?: boolean | null;
  progress?: number | null;
  error?: string | null;
}

export interface UpdateNotice {
  text: string;
  url: string | null;
}

/**
 * The notice to show when Decaid has an update available, or null. Only the
 * `available` phase means "an update is available"; `latestVersion` is required
 * to name it. This never sends a check or install command.
 */
export function updateNotice(state: DecaidUpdateState | null | undefined): UpdateNotice | null {
  if (!state || state.phase !== "available" || !state.latestVersion) return null;
  return { text: `Decaid ${state.latestVersion} is available`, url: state.releaseUrl ?? null };
}

/**
 * Reads the update snapshot once and follows `/ws/v1/update` for phase changes,
 * merging the stream over the snapshot so `releaseUrl` (only in the snapshot)
 * stays available.
 */
export function useDecaidUpdate(): DecaidUpdateState | null {
  const { data: snapshot } = useQuery({
    queryKey: ["decaid-update"],
    queryFn: async (): Promise<DecaidUpdateState | null> => {
      const res = await fetch(restUrl("/update"));
      return res.ok ? ((await res.json()) as DecaidUpdateState) : null;
    },
    staleTime: Infinity,
  });
  const [live, setLive] = useState<DecaidUpdateState | null>(null);
  useJsonSocket<DecaidUpdateState>("/update", setLive);

  if (!live) return snapshot ?? null;
  return { ...snapshot, ...live };
}
