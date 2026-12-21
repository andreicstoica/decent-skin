import { useEffect, useState } from "react";
import { isRefillRequired, useSetRefillLevel, type useWater } from "../api/useWater";
import {
  useMachineCommand,
  useMaintenance,
  useMarkCleaned,
  useSetCleanInterval,
  type MachineCommand,
} from "../api/useMaintenance";
import type { MachineState } from "../api/types";
import { CleaningWizard } from "../components/CleaningWizard";
import { DescaleModal } from "../components/DescaleModal";
import { NumberSlider } from "../components/ui/NumberSlider";
import { ProgressBar } from "../components/ui/ProgressBar";
import { useCleaning, usePendingCleaningRestore } from "../api/useCleaning";
import { isCleaningProfile } from "../api/cleaningPlan";
import { useWorkflow } from "../api/useWorkflow";

type Water = ReturnType<typeof useWater>;

export function Tank({ water, tankFullMm }: { water: Water; tankFullMm: number }) {
  const setRefill = useSetRefillLevel();
  const [previewRefill, setPreviewRefill] = useState<number | null>(null);

  if (!water) {
    return (
      <section className="group">
        <div className="group__h"><h2 className="lbl">Tank</h2></div>
        <p className="row__sub section__empty">Waiting for tank level…</p>
      </section>
    );
  }

  const tone = water.status === "refill" ? "urgent" : water.status === "low" ? "low" : "default";

  return (
    <section className="group">
      <div className="group__h">
        <h2 className="lbl">Tank</h2>
        {water.status !== "ok" && (
          <span className={`tag ${water.status === "refill" ? "tag--urgent" : "tag--quiet"}`}>
            {water.status === "refill" ? "Refill" : "Low"}
          </span>
        )}
      </div>

      <div className="gauge">
        <ProgressBar
          label={`${Math.round(water.fraction * 100)}% full`}
          value={`${water.currentLevel.toFixed(0)} / ${tankFullMm} mm`}
          fraction={water.fraction}
          marker={(previewRefill ?? water.refillLevel) / tankFullMm}
          tone={tone}
        />
      </div>

      <NumberSlider
        variant="field"
        label="Refill alert"
        unit="mm"
        value={water.refillLevel}
        range={{ min: 0, max: tankFullMm, step: 1, places: 0 }}
        disabled={setRefill.isPending}
        onPreview={setPreviewRefill}
        onCommit={(mm, settled) => setRefill.mutate(mm, { onSettled: settled })}
      />
      {setRefill.isError && <p className="err" role="alert">Could not save refill level.</p>}
    </section>
  );
}

export function Cleaning({
  state,
  refillRequired = false,
  onCleaned,
}: {
  state: MachineState;
  refillRequired?: boolean;
  onCleaned?: () => void;
}) {
  const { shotsSinceClean, cleanIntervalShots, lastCleanedAt, due, capped, countUnavailable, isLoading } = useMaintenance();
  const markCleaned = useMarkCleaned();
  const setCleanInterval = useSetCleanInterval();
  const command = useMachineCommand();
  const [previewInterval, setPreviewInterval] = useState<number | null>(null);
  const shownInterval = previewInterval ?? cleanIntervalShots;
  const [armed, setArmed] = useState<MachineCommand | null>(null);
  const [cleaningOpen, setCleaningOpen] = useState(false);
  const [descaleOpen, setDescaleOpen] = useState(false);
  const { data: pendingRestore } = usePendingCleaningRestore();
  const { data: workflow } = useWorkflow();
  // A saved profile only needs restoring while the machine holds a cleaning
  // profile; after the user picks another profile it is stale.
  const stranded = !!pendingRestore && isCleaningProfile(workflow?.profile);
  const leftover = useCleaning();

  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(null), 4000);
    return () => clearTimeout(timer);
  }, [armed]);

  const last = lastCleanedAt ? new Date(lastCleanedAt).toLocaleDateString() : null;
  const cycles: { label: string; state: MachineCommand; confirm: boolean }[] = [
    { label: "Steam rinse", state: "steamRinse", confirm: false },
  ];

  return (
    <section className="group">
      <div className="group__h">
        <h2 className="lbl">Cleaning</h2>
        {due && <span className="tag tag--urgent">Due</span>}
      </div>

      <div className="gauge">
        <ProgressBar
          label={countUnavailable ? "Shot count unavailable" : last ? `Last ${last}` : "Shots since clean"}
          value={isLoading || countUnavailable ? "—" : `${shotsSinceClean}${capped ? "+" : ""} / ${shownInterval}`}
          fraction={shownInterval > 0 ? shotsSinceClean / shownInterval : 0}
          tone={due ? "urgent" : "default"}
        />
        <div className="gauge__nums">
          <span className="actions__end" />
          <button
            type="button"
            className="btn btn--quiet btn--compact"
            onClick={() => markCleaned.mutate()}
            disabled={markCleaned.isPending || shotsSinceClean === 0}
          >
            <span className="btn__stack">
              <span className={markCleaned.isPending ? "btn__slot--hidden" : undefined}>Mark cleaned</span>
              <span className={markCleaned.isPending ? undefined : "btn__slot--hidden"} aria-hidden={!markCleaned.isPending}>
                Saving…
              </span>
            </span>
          </button>
        </div>
      </div>

      <NumberSlider
        variant="field"
        label="Clean interval"
        unit="shots"
        value={cleanIntervalShots}
        range={{ min: 10, max: 500, step: 5, places: 0 }}
        disabled={setCleanInterval.isPending}
        onPreview={setPreviewInterval}
        onCommit={(n, settled) => setCleanInterval.mutate(n, { onSettled: settled })}
      />

      <div className="cycles">
        <button
          type="button"
          className="mode cycle"
          disabled={state !== "idle" || refillRequired}
          onClick={() => setCleaningOpen(true)}
        >
          Start cleaning
        </button>
        {cycles.map((cycle) => {
          const running = state === cycle.state;
          const isArmed = armed === cycle.state;
          return (
            <button
              type="button"
              key={cycle.state}
              className={`mode cycle ${running ? "mode--on" : ""} ${isArmed ? "cycle--armed" : ""}`}
              disabled={command.isPending || (!running && (state !== "idle" || refillRequired))}
              onClick={() => {
                if (running) return command.mutate("idle");
                if (cycle.confirm && !isArmed) return setArmed(cycle.state);
                setArmed(null);
                command.mutate(cycle.state);
              }}
            >
              {running ? "Stop" : isArmed ? `Confirm ${cycle.label.toLowerCase()}` : cycle.label}
            </button>
          );
        })}
        <button
          type="button"
          className={`mode cycle ${state === "descaling" ? "mode--on" : ""}`}
          disabled={command.isPending || (state !== "descaling" && (state !== "idle" || refillRequired))}
          onClick={() => (state === "descaling" ? command.mutate("idle") : setDescaleOpen(true))}
        >
          {state === "descaling" ? "Stop descale" : "Descale"}
        </button>
      </div>

      {refillRequired && (
        <p className="row__sub section__hint" role="status">
          Refill the water tank before starting a cycle.
        </p>
      )}

      {armed && (
        <p className="row__sub section__hint" aria-live="polite">
          Tap again to start.
        </p>
      )}
      {(command.isError || markCleaned.isError || setCleanInterval.isError) && (
        <p className="err" role="alert">Command failed.</p>
      )}
      {stranded && !cleaningOpen && (
        <div className="field">
          <span className="row__sub">The cleaning profile may still be loaded.</span>
          <button
            type="button"
            className="btn btn--quiet btn--compact"
            disabled={leftover.restoring || state === "espresso" || state === "flush"}
            onClick={() => void leftover.restore()}
          >
            {leftover.restoring ? "Restoring…" : "Restore espresso profile"}
          </button>
        </div>
      )}
      {leftover.restoreError && <p className="err" role="alert">Could not restore your espresso profile.</p>}
      {cleaningOpen && (
        <CleaningWizard
          state={state}
          onClose={() => setCleaningOpen(false)}
          onFinished={() => {
            setCleaningOpen(false);
            onCleaned?.();
          }}
        />
      )}
      {descaleOpen && (
        <DescaleModal
          state={state}
          onClose={() => setDescaleOpen(false)}
        />
      )}
    </section>
  );
}

export function WaterView({
  state,
  water,
  tankFullMm,
}: {
  state: MachineState;
  water: Water;
  tankFullMm: number;
}) {
  const refillRequired = isRefillRequired(water?.status, state);
  return (
    <div className="panel">
      <div className="water">
        <Tank water={water} tankFullMm={tankFullMm} />
        <Cleaning state={state} refillRequired={refillRequired} />
      </div>
    </div>
  );
}
