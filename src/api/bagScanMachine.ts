import type { BagCandidate } from "./bagLookup";
import type { Bean, BeanBatchRecord } from "./useBeans";

export type BagScanPhaseState =
  | { phase: "idle"; progress: null }
  | { phase: "preparing"; progress: { done: number; total: number } | null }
  | { phase: "reading"; progress: null }
  | { phase: "searching"; progress: null }
  | { phase: "done"; progress: null };

export interface BagScanState {
  scan: BagScanPhaseState;
  photoNotice: string | null;
  summary: string | null;
  error: string | null;
  bagWarnings: string[];
  lookupConflicts: string[];
  candidates: BagCandidate[];
}

export type BagSaveStage =
  | { kind: "unsaved" }
  | { kind: "bean-saved"; bean: Bean }
  | { kind: "bag-saved"; bean: Bean; batch: BeanBatchRecord };

export type BagScanAction =
  | {
      type: "start-prepare";
      progress: { done: number; total: number } | null;
      photoNotice: string | null;
    }
  | { type: "prepare-progress"; progress: { done: number; total: number } }
  | { type: "finish-prepare"; error?: string | null }
  | { type: "remove-photo" }
  | { type: "start-read" }
  | { type: "apply-read"; warnings: string[]; summary?: string }
  | { type: "read-failed"; error: string }
  | { type: "start-search"; clearPrevious: boolean }
  | {
      type: "search-done";
      summary: string;
      conflicts: string[];
      candidates: BagCandidate[];
    }
  | { type: "search-failed"; error: string };

export const INITIAL_BAG_SCAN_STATE: BagScanState = {
  scan: { phase: "idle", progress: null },
  photoNotice: null,
  summary: null,
  error: null,
  bagWarnings: [],
  lookupConflicts: [],
  candidates: [],
};

export function isBagScanBusy(state: BagScanState): boolean {
  const { phase } = state.scan;
  return phase === "preparing" || phase === "reading" || phase === "searching";
}

export function reduceBagScan(state: BagScanState, action: BagScanAction): BagScanState {
  switch (action.type) {
    case "start-prepare":
      return {
        scan: { phase: "preparing", progress: action.progress },
        photoNotice: action.photoNotice,
        summary: null,
        error: null,
        bagWarnings: [],
        lookupConflicts: [],
        candidates: [],
      };
    case "prepare-progress":
      if (state.scan.phase !== "preparing") return state;
      return { ...state, scan: { phase: "preparing", progress: action.progress } };
    case "finish-prepare":
      return {
        ...state,
        scan: { phase: "idle", progress: null },
        error: action.error ?? null,
      };
    case "remove-photo":
      return INITIAL_BAG_SCAN_STATE;
    case "start-read":
      return {
        scan: { phase: "reading", progress: null },
        photoNotice: null,
        summary: null,
        error: null,
        bagWarnings: [],
        lookupConflicts: [],
        candidates: [],
      };
    case "apply-read":
      return {
        ...state,
        bagWarnings: action.warnings,
        ...(action.summary !== undefined
          ? { summary: action.summary, scan: { phase: "done", progress: null } }
          : {}),
      };
    case "read-failed":
      return {
        ...state,
        scan: { phase: "idle", progress: null },
        error: action.error,
      };
    case "start-search":
      return action.clearPrevious
        ? {
            ...state,
            scan: { phase: "searching", progress: null },
            summary: null,
            error: null,
            lookupConflicts: [],
            candidates: [],
          }
        : { ...state, scan: { phase: "searching", progress: null } };
    case "search-done":
      return {
        ...state,
        scan: { phase: "done", progress: null },
        summary: action.summary,
        lookupConflicts: action.conflicts,
        candidates: action.candidates,
      };
    case "search-failed":
      return {
        ...state,
        scan: { phase: "done", progress: null },
        error: action.error,
      };
  }
}
