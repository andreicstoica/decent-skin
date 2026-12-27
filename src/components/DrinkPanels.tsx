import { useId, useState } from "react";
import { DEFAULT_DRINK_PRESETS, type SteamPreset, type WaterPreset } from "../api/useDrinkPresets";
import { DEFAULT_FLUSH_PRESETS } from "../api/flushPresets";
import { useUpdateWorkflow, useWorkflow } from "../api/useWorkflow";
import { NumberSlider } from "./ui/NumberSlider";
import { useCountdown } from "../api/useCountdown";
import { usePassed } from "../api/usePassed";
import type { useFlushPresets } from "../api/useFlushPresets";
import "./FlushPanel.css";
import "./UtilityReadout.css";
import {
  FLUSH_RANGE,
  matchesSteamPreset,
  STEAM_RANGE,
  presetSummary,
  useSteam,
  useWaterPresets,
  WATER_RANGE,
} from "./drinkControls";

export function OnOff({ labelId, on, onChange }: { labelId: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="seg" role="group" aria-labelledby={labelId}>
      {([false, true] as const).map((v) => (
        <button
          type="button"
          key={String(v)}
          className={`seg__b ${on === v ? "seg__b--on" : ""}`}
          aria-pressed={on === v}
          onClick={() => on !== v && onChange(v)}
        >
          {v ? "On" : "Off"}
        </button>
      ))}
    </div>
  );
}

function PresetCard({ label, summary, pressed, disabled, onClick }: {
  label: string; summary?: string; pressed: boolean; disabled?: boolean; onClick: () => void;
}) {
  return (
    <button type="button" className={`preset ${pressed ? "preset--on" : ""}`} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
      <span className="preset__l">{label}</span>
      {summary && <span className="preset__s num">{summary}</span>}
    </button>
  );
}

const Failed = () => (
  <p className="err" role="alert">Decaid did not take that change. Check the gateway and try again.</p>
);

export function SteamPanel() {
  const { presets, active, applied, heaterOn, setHeater, select, update, failed } = useSteam();
  const heaterId = useId();
  // Decided once: a row that came and went would slide a preset under a second tap.
  const [offOnOpen] = useState(applied?.targetTemperature === 0);
  const activeId = matchesSteamPreset(active, applied) ? active.id : undefined;
  const defaults = DEFAULT_DRINK_PRESETS.steam.find((p) => p.id === active.id);
  const save = (patch: Partial<Omit<SteamPreset, "id">>, settled: () => void) =>
    update.mutate({ id: active.id, patch }, { onSettled: settled });

  return (
    <div className="drink">
      {offOnOpen && (
        <div className="heater-off">
          <span className="heater-off__t">Steam heater is {heaterOn ? "on" : "off"}</span>
          {!heaterOn && <button type="button" className="btn" onClick={() => setHeater(true)}>Turn on steam heater</button>}
        </div>
      )}
      <div className="presets" role="group" aria-label="Steam size">
        {presets.map((preset) => (
          <PresetCard key={preset.id} label={preset.label} summary={presetSummary(preset)}
            pressed={preset.id === activeId} disabled={!heaterOn || select.isPending || update.isPending}
            onClick={() => preset.id !== activeId && select.mutate(preset.id)} />
        ))}
      </div>
      <div className="dials drink__dials" key={active.id}>
        <NumberSlider
          label="Flow" unit="mL/s"
          value={applied?.flow ?? active.flow}
          defaultValue={defaults?.flow}
          range={STEAM_RANGE.flow}
          disabled={!heaterOn || select.isPending || update.isPending}
          onCommit={(flow, settled) => save({ flow }, settled)}
        />
        <NumberSlider
          ruled
          label="Temp" unit="°C"
          value={heaterOn ? applied?.targetTemperature : active.targetTemperature}
          defaultValue={defaults?.targetTemperature}
          range={STEAM_RANGE.temp}
          disabled={!heaterOn || select.isPending || update.isPending}
          onCommit={(targetTemperature, settled) => save({ targetTemperature }, settled)}
        />
        <NumberSlider
          ruled
          label="Duration" unit="s"
          value={applied?.duration ?? active.duration}
          defaultValue={defaults?.duration}
          range={STEAM_RANGE.duration}
          disabled={!heaterOn || select.isPending || update.isPending}
          onCommit={(duration, settled) => save({ duration }, settled)}
        />
        <div className="dial dial--ruled">
          <span className="lbl" id={heaterId}>Heater</span>
          <OnOff labelId={heaterId} on={heaterOn} onChange={setHeater} />
        </div>
      </div>
      {failed && <Failed />}
    </div>
  );
}

export function WaterPanel() {
  const { presets, active, select, update, failed } = useWaterPresets();
  const { data: workflow } = useWorkflow();
  const updateWorkflow = useUpdateWorkflow();
  const [editingCustom, setEditingCustom] = useState(false);

  const hot = workflow?.hotWaterData;
  // Workflow telemetry can arrive before the corresponding preset write completes.
  const custom = editingCustom || (!update.isPending && (!matchesSteamPreset(active, hot) || active.volume !== hot?.volume));
  const volume = hot?.volume ?? active.volume;
  const temp = hot?.targetTemperature ?? active.targetTemperature;
  const flow = hot?.flow ?? active.flow;
  const duration = hot?.duration ?? active.duration;
  const defaults = custom ? undefined : DEFAULT_DRINK_PRESETS.water.find((p) => p.id === active.id);
  const busy = select.isPending || update.isPending || updateWorkflow.isPending;

  const save = (patch: Partial<Omit<WaterPreset, "id">>, settled: () => void) => {
    if (custom) {
      updateWorkflow.mutate({ hotWaterData: patch }, { onSettled: settled });
      return;
    }
    update.mutate({ id: active.id, patch }, { onSettled: settled });
  };

  return (
    <div className="drink">
      <div className="presets presets--4" role="group" aria-label="Cup size">
        {presets.map((preset) => {
          const on = !custom && preset.id === active.id;
          return (
            <PresetCard
              key={preset.id}
              label={preset.label}
              summary={presetSummary(preset)}
              pressed={on}
              disabled={select.isPending || update.isPending || updateWorkflow.isPending}
              onClick={() => {
                setEditingCustom(false);
                if (!on) select.mutate(preset.id);
              }}
            />
          );
        })}
        <PresetCard label="Custom" disabled={busy} pressed={custom} onClick={() => setEditingCustom(true)} />
      </div>
      <div className="dials drink__dials" key={custom ? "custom" : active.id}>
        <NumberSlider
          disabled={busy}
          label="Volume" unit="mL"
          value={volume}
          defaultValue={defaults?.volume}
          range={WATER_RANGE.volume}
          onCommit={(v, settled) => save({ volume: v }, settled)}
        />
        <NumberSlider
          disabled={busy}
          ruled
          label="Temp" unit="°C"
          value={temp}
          defaultValue={defaults?.targetTemperature}
          range={WATER_RANGE.temp}
          onCommit={(targetTemperature, settled) => save({ targetTemperature }, settled)}
        />
        <NumberSlider
          disabled={busy}
          ruled
          label="Flow" unit="mL/s"
          value={flow}
          defaultValue={defaults?.flow}
          range={WATER_RANGE.flow}
          onCommit={(f, settled) => save({ flow: f }, settled)}
        />
        <NumberSlider
          disabled={busy}
          ruled
          label="Duration" unit="s"
          value={duration}
          defaultValue={defaults?.duration}
          range={WATER_RANGE.duration}
          onCommit={(d, settled) => save({ duration: d }, settled)}
        />
      </div>
      {(failed || updateWorkflow.isError) && <Failed />}
    </div>
  );
}

export function FlushPanel({ flushing, flush }: { flushing: boolean; flush: ReturnType<typeof useFlushPresets> }) {
  const { presets, applied, activeId, mutation, failed } = flush;
  const busy = mutation.isPending || !presets;
  const fields = [
    { field: "targetTemperature", label: "Temp", unit: "°C", range: FLUSH_RANGE.temp },
    { field: "duration", label: "Duration", unit: "s", range: FLUSH_RANGE.duration },
    { field: "flow", label: "Flow", unit: "mL/s", range: FLUSH_RANGE.flow },
  ] as const;

  return (
    <div className="drink drink--flush">
      <div className="presets" role="group" aria-label="Flush preset">
        {(["quick", "standard", "custom"] as const).map((id) => (
          <PresetCard
            key={id}
            label={id === "quick" ? "Quick" : id === "standard" ? "Standard" : "Custom"}
            summary={presets?.[id] ? presetSummary(presets[id]) : undefined}
            pressed={activeId === id}
            disabled={flushing || busy}
            onClick={() => mutation.mutate({ id })}
          />
        ))}
      </div>
      <div className="dials drink__dials flush__dials" aria-busy={busy}>
        {fields.map(({ field, label, unit, range }) => {
          const value = applied?.[field];
          const defaultValue = activeId === "quick" || activeId === "standard"
            ? DEFAULT_FLUSH_PRESETS[activeId][field]
            : undefined;
          // Commit on release; the countdown continues to use applied workflow values.
          const editable = activeId && !busy && value !== undefined && !(flushing && field === "duration");
          return (
            <NumberSlider key={field} label={label} unit={unit} value={value} defaultValue={defaultValue} range={range}
              disabled={!editable}
              onCommit={(next, settled) => activeId ? mutation.mutate({ id: activeId, patch: { [field]: next } }, { onSettled: settled }) : settled()}
            />
          );
        })}
      </div>
      {failed && <p className="err" role="alert">Could not apply or save the flush settings. The controls show the current workflow values; try again.</p>}
    </div>
  );
}

const utilityNames = { steam: "Steam", hotWater: "Water", flush: "Flush" } as const;
const runningNames = { steam: "Steaming", hotWater: "Hot water", flush: "Flushing" } as const;

const PURGE_ARM_MS = 1000;
// A recorded purge takes 2 to 6 seconds, including the pause before it.
const PURGE_OVERDUE_MS = 15_000;

/**
 * Takes the place of Stop, so it is a separate button that stays off for a
 * moment: a tap meant for Stop must not blow steam into the milk. It also needs
 * a machine report newer than the one it appeared with, which may be an old one.
 */
function PurgeButton({ disabled, reportedAt, onPurge }: { disabled?: boolean; reportedAt: string; onPurge: () => void }) {
  const [firstReport] = useState(reportedAt);
  const armed = usePassed("armed", PURGE_ARM_MS) && reportedAt !== firstReport;
  return (
    <button type="button" className="utility-readout__stop" disabled={disabled || !armed} onClick={onPurge}>
      Purge wand
    </button>
  );
}

/** The takeover shown while steam, hot water, or flush runs. */
export function UtilityReadout({ mode, duration, flushLeft, weight, onStop, stopping, purging, awaitingPurge, reportedAt, contactLost, stopError, note }: {
  mode: keyof typeof utilityNames;
  duration?: number;
  flushLeft: number;
  weight: number | null;
  onStop: () => void;
  stopping?: boolean;
  purging?: boolean;
  awaitingPurge?: boolean;
  /** Timestamp of the machine report shown. */
  reportedAt: string;
  /** No machine report lately: what is shown may be out of date. */
  contactLost?: boolean;
  stopError?: string | null;
  note?: string | null;
}) {
  const flush = mode === "flush";
  const estimate = useCountdown(!flush, duration ?? 0);
  const secondsLeft = flush ? flushLeft : estimate;
  const hasTimer = flush || (Number.isFinite(duration) && (duration ?? 0) > 0);
  const timerLabel = "Remaining";
  const purgeOverdue = usePassed(purging ? "purging" : null, PURGE_OVERDUE_MS);
  const transition = contactLost ? `Lost contact with the machine. ${
    purging ? "The wand may be purging, keep clear."
      : awaitingPurge ? "Take the milk away before you press stop on the group head."
      : "Use the group head to stop."}`
    : purging ? (purgeOverdue ? "Still purging? Stop it at the group head." : "Purging the wand. Keep clear.")
    : awaitingPurge && stopping ? "Stop sent. The wand may purge, keep clear."
    : awaitingPurge ? "Take the milk away, then purge the wand."
    : stopping ? "Stopping…" : null;
  // Decaid programs these timeouts on the DE1. An on-screen zero is not
  // confirmation that the machine has stopped; keep Stop available until idle.
  const finishing = hasTimer && secondsLeft <= 0;

  return (
    <section className="utility-readout" aria-label={`${utilityNames[mode]} readout`}>
      <div className="utility-readout__center">
        <h2 className="utility-readout__mode">{awaitingPurge ? "Steam finished" : runningNames[mode]}</h2>
        {transition && <p className="utility-readout__status" role="status">{transition}</p>}
        {mode === "hotWater" && (
          <div className="utility-readout__metric">
            <span className="num utility-readout__number">{weight?.toFixed(1) ?? "—"}<span className="utility-readout__unit">g</span></span>
            <span className="lbl">In cup</span>
          </div>
        )}
        {hasTimer && !transition && (
          <div className="utility-readout__metric" role="timer" aria-label={timerLabel}>
            <span className="num utility-readout__number">{Math.max(0, Math.ceil(secondsLeft))}<span className="utility-readout__unit">s</span></span>
            <span className="lbl">{timerLabel}</span>
            {finishing && <span className="row__sub" role="status">Waiting for machine to stop…</span>}
          </div>
        )}
        {note && !transition && <p className="utility-readout__status" role="status">{note}</p>}
      </div>
      <div className="utility-readout__actions">
        {stopError && <p className="err" role="alert">{stopError}</p>}
        {awaitingPurge ? (
          <PurgeButton key="purge" reportedAt={reportedAt} disabled={stopping || contactLost} onPurge={onStop} />
        ) : (
          <button key="stop" type="button" className="utility-readout__stop" disabled={stopping || purging} onClick={onStop}>
            {purging ? "Purging…" : stopping ? "Stopping…" : `Stop ${utilityNames[mode]}`}
          </button>
        )}
      </div>
    </section>
  );
}
