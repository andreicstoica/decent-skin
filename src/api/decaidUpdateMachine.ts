export const UPDATE_PHASES = [
  "idle",
  "checking",
  "available",
  "downloading",
  "installing",
  "error",
] as const;

export type DecaidUpdatePhase = (typeof UPDATE_PHASES)[number];

export function parseUpdatePhase(raw: unknown): DecaidUpdatePhase | null {
  return typeof raw === "string" && (UPDATE_PHASES as readonly string[]).includes(raw)
    ? (raw as DecaidUpdatePhase)
    : null;
}

export function isUpdateBusyPhase(phase: DecaidUpdatePhase | null | undefined): boolean {
  return phase === "checking" || phase === "downloading" || phase === "installing";
}

export interface UpdateCommandError {
  error?: string | null;
  reason?: string;
  url?: string;
}

export type UpdateCommandState =
  | { kind: "idle" }
  | { kind: "pending"; action: "check" | "install" }
  | { kind: "error"; detail: UpdateCommandError };

export type UpdateCommandEvent =
  | { type: "request"; action: "check" | "install" }
  | { type: "frame-error"; detail: UpdateCommandError }
  | { type: "frame-phase" }
  | { type: "disconnect" }
  | { type: "timeout" }
  | { type: "send-failed" };

export function reduceUpdateCommand(
  state: UpdateCommandState,
  event: UpdateCommandEvent,
): UpdateCommandState {
  switch (event.type) {
    case "request":
      return state.kind === "pending" ? state : { kind: "pending", action: event.action };
    case "frame-error":
      return { kind: "error", detail: event.detail };
    case "frame-phase":
      return state.kind === "pending" ? { kind: "idle" } : state;
    case "disconnect":
      return state.kind === "pending"
        ? {
            kind: "error",
            detail: { error: "Connection lost. Check Decaid before trying again." },
          }
        : state;
    case "timeout":
      return state.kind === "pending"
        ? {
            kind: "error",
            detail: { error: "Decaid did not reply. Check its updater before trying again." },
          }
        : state;
    case "send-failed":
      return { kind: "error", detail: { error: "Connect to Decaid to check for updates." } };
  }
}
