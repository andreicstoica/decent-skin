import { useEffect, useReducer, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { restUrl } from "./gateway";
import { useJsonChannel } from "./useJsonSocket";
import {
  isUpdateBusyPhase,
  parseUpdatePhase,
  reduceUpdateCommand,
  type DecaidUpdatePhase,
  type UpdateCommandError,
} from "./decaidUpdateMachine";

/**
 * Decaid's app-update state. `GET /api/v1/update` carries `releaseNotes` and
 * `releaseUrl`; the `/ws/v1/update` stream adds `progress` and carries the
 * phase changes. `phase` is one of `idle`, `checking`, `available`,
 * `downloading`, `installing`, `error`.
 */
export interface DecaidUpdateState {
  phase?: DecaidUpdatePhase | null;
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

function normalizeUpdateFrame(raw: Record<string, unknown>): DecaidUpdateState {
  const phase = raw.phase === undefined ? undefined : parseUpdatePhase(raw.phase);
  return { ...(raw as DecaidUpdateState), ...(phase !== undefined ? { phase } : {}) };
}

/** Command errors are requester-local; never mix them into shared update state. */
export function useDecaidUpdateControls() {
  const { data: snapshot } = useQuery({
    queryKey: ["decaid-update"],
    queryFn: async (): Promise<DecaidUpdateState | null> => {
      const res = await fetch(restUrl("/update"));
      return res.ok ? normalizeUpdateFrame((await res.json()) as Record<string, unknown>) : null;
    },
    staleTime: Infinity,
  });
  const [live, setLive] = useState<DecaidUpdateState | null>(null);
  const [cmd, dispatchCmd] = useReducer(reduceUpdateCommand, { kind: "idle" });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const finishTimer = () => { clearTimeout(timer.current); };
  useEffect(() => () => clearTimeout(timer.current), []);

  const { state, send } = useJsonChannel<Record<string, unknown>>("/update", (rawFrame) => {
    if (!rawFrame || typeof rawFrame !== "object") return;
    const frame = normalizeUpdateFrame(rawFrame);
    if (!frame.phase && frame.error) {
      finishTimer();
      dispatchCmd({ type: "frame-error", detail: frame });
      return;
    }
    if (!frame.phase) return;
    setLive((previous) => ({ ...previous, ...frame }));
    finishTimer();
    dispatchCmd({ type: "frame-phase" });
  }, (open) => {
    if (!open) {
      finishTimer();
      dispatchCmd({ type: "disconnect" });
    }
  });

  const update = live ? { ...snapshot, ...live } : snapshot ?? null;
  const pending = cmd.kind === "pending" ? cmd.action : null;
  const commandError: UpdateCommandError | null = cmd.kind === "error" ? cmd.detail : null;
  const busy = pending !== null || isUpdateBusyPhase(update?.phase);

  const command = (action: "check" | "install") => {
    if (
      busy ||
      (action === "install" && (update?.phase !== "available" || !update.installable))
    ) {
      return;
    }
    dispatchCmd({ type: "request", action });
    timer.current = setTimeout(() => {
      dispatchCmd({ type: "timeout" });
    }, 30_000);
    if (!send({ command: action })) {
      finishTimer();
      dispatchCmd({ type: "send-failed" });
    }
  };
  return { update, pending, busy, connected: state === "open", commandError, command };
}

export function useDecaidUpdate(): DecaidUpdateState | null {
  return useDecaidUpdateControls().update;
}
