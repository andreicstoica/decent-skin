import { memo, useId, useMemo, useState, type ReactNode } from "react";
import type { Workflow } from "../api/useWorkflow";
import type { TracePoint } from "../api/useShotTrace";
import { ShotChart } from "./ui/ShotChart";
import { GhostIcon } from "./ui/icons";
import { ghostMatch, graphProfile } from "./shotGraph";
import { useShotHorizon } from "./useShotHorizon";
import { useGhostShot } from "./useGhostShot";

const EMPTY: TracePoint[] = [];

export const BrewGraph = memo(function BrewGraph({ workflow, trace, live, elapsed, timestamp, children }: {
  workflow: Workflow | null | undefined; trace: TracePoint[]; live: boolean; elapsed: number; timestamp: string;
  children?: (ghostToggle: ReactNode) => ReactNode;
}) {
  const [ghostOn, setGhostOn] = useState(false);
  const ghostStatusId = useId();
  // Freeze profile identity + history cutoff for a run. Workflow polling or
  // a just-saved shot must not quietly swap the comparison under a live trace.
  const machineTime = Date.parse(timestamp);
  const before = Number.isFinite(machineTime) ? machineTime - (live ? Math.max(0, elapsed) * 1000 : 0) : 0;
  const historyHorizon = useShotHorizon(workflow?.profile, workflow?.profile?.title, !live);
  const [session, setSession] = useState({ live, workflow, before, horizon: historyHorizon });
  if (session.live !== live) {
    // On entry elapsed can still be the previous shot's timer until its effect
    // resets. Use this transition's machine time, not that stale elapsed value.
    setSession({ live, workflow, before: Number.isFinite(machineTime) ? machineTime : 0, horizon: historyHorizon });
  }
  const current = live ? session.workflow : workflow;
  const profile = useMemo(() => graphProfile(current?.profile), [current?.profile]);
  const match = useMemo(() => ghostMatch(current), [current]);
  const comparing = ghostOn;
  const ghost = useGhostShot(match, comparing, live ? session.before : Number.POSITIVE_INFINITY);
  const previous = ghost.data?.shot;
  const noMatch = "Select a profile and bean batch to compare.";
  const unavailable = !match ? { short: "No bean/profile", detail: noMatch } :
    ghost.isError ? { short: "History unavailable", detail: "History unavailable. Toggle Ghost off and back on to retry." } :
    ghost.isFetching ? { short: "Finding shot…", detail: "Finding the latest matching shot…" } :
    ghost.data?.incomplete ? { short: "No match in range", detail: "No match in checked history." } :
    !previous ? { short: "No match", detail: "No matching completed shot with a usable trace." } : null;
  const date = previous && new Date(previous.timestamp);
  const source = date?.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const status = comparing ? unavailable?.detail ?? `Ghost from ${source}, ${date?.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}. Same profile and bean batch.` :
    match ? "Compare the last completed shot for this profile and bean batch. Failed or incomplete shots are excluded." : noMatch;

  const toggle = live ? (
    <button type="button" className="read__ghost" aria-label="Ghost comparison" aria-pressed={ghostOn}
      aria-describedby={ghostStatusId} onClick={() => setGhostOn((on) => !on)}
      disabled={!match && !ghostOn} title={`Ghost comparison: ${status}`}>
      <span className="chart__ghost-icon">
        <GhostIcon filled={ghostOn} />
      </span>
      <span className="sr-only" id={ghostStatusId} role="status">{status}</span>
    </button>
  ) : (
    <button type="button" className={`plan__ghost ${ghostOn ? "plan__ghost--on" : ""}`} aria-label="Ghost comparison"
      aria-pressed={ghostOn} aria-describedby={ghostStatusId} onClick={() => setGhostOn((on) => !on)}
      disabled={!match && !ghostOn} title={`Ghost comparison: ${status}`}>
      <GhostIcon filled={ghostOn} />
      <span className="plan__ghost-label">Last shot</span>
      <span className="sr-only" id={ghostStatusId} role="status">{status}</span>
    </button>
  );

  return (
    <>
      {children?.(toggle)}
      <ShotChart
        trace={live ? trace : EMPTY}
        ghost={comparing && !unavailable ? previous?.trace : undefined}
        profile={profile}
        live={live}
        liveHorizon={live ? session.horizon : historyHorizon}
        showLegend={live}
        label={live ? "Live espresso trace and pump targets" : "Planned profile targets"}
      />
    </>
  );
});
