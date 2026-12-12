import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { restUrl } from "./gateway";
import { useJsonChannel } from "./useJsonSocket";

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
  reason?: string;
  url?: string;
}

export interface UpdateNotice {
  text: string;
  url: string | null;
}

export function updateNotice(state: DecaidUpdateState | null | undefined): UpdateNotice | null {
  if (!state || state.phase !== "available" || !state.latestVersion) return null;
  return { text: `Decaid ${state.latestVersion} is available`, url: state.releaseUrl ?? null };
}

/** Command errors are requester-local; never mix them into shared update state. */
export function useDecaidUpdateControls() {
  const { data: snapshot } = useQuery({
    queryKey: ["decaid-update"],
    queryFn: async (): Promise<DecaidUpdateState | null> => {
      const res = await fetch(restUrl("/update"));
      return res.ok ? ((await res.json()) as DecaidUpdateState) : null;
    },
    staleTime: Infinity,
  });
  const [live, setLive] = useState<DecaidUpdateState | null>(null);
  const [pending, setPending] = useState<"check" | "install" | null>(null);
  const [commandError, setCommandError] = useState<DecaidUpdateState | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const requested = useRef(false);
  const finish = () => { clearTimeout(timer.current); requested.current = false; setPending(null); };
  useEffect(() => () => clearTimeout(timer.current), []);
  const { state, send } = useJsonChannel<DecaidUpdateState>("/update", (frame) => {
    if (!frame || typeof frame !== "object") return;
    if (!frame.phase && frame.error) {
      setCommandError(frame);
      finish();
      return;
    }
    if (!frame.phase) return;
    setLive((previous) => ({ ...previous, ...frame }));
    if (requested.current) finish();
  }, (open) => {
    if (!open && requested.current) {
      finish();
      setCommandError({ error: "Connection lost. Check Decaid before trying again." });
    }
  });
  const update = live ? { ...snapshot, ...live } : snapshot ?? null;
  const busy = !!pending || ["checking", "downloading", "installing"].includes(update?.phase ?? "");
  const command = (action: "check" | "install") => {
    if (busy || requested.current || (action === "install" && (update?.phase !== "available" || !update.installable))) return;
    setCommandError(null);
    requested.current = true;
    setPending(action);
    timer.current = setTimeout(() => {
      finish();
      setCommandError({ error: "Decaid did not reply. Check its updater before trying again." });
    }, 30_000);
    if (!send({ command: action })) {
      finish();
      setCommandError({ error: "Connect to Decaid to check for updates." });
    }
  };
  return { update, pending, busy, connected: state === "open", commandError, command };
}

export function useDecaidUpdate(): DecaidUpdateState | null {
  return useDecaidUpdateControls().update;
}
