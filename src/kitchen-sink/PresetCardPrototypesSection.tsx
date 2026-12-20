import { useState } from "react";
import { DEFAULT_FLUSH_PRESETS, type FlushValues } from "../api/flushPresets";
import { DEFAULT_DRINK_PRESETS } from "../api/useDrinkPresets";
import "./PresetCardPrototypes.css";

const options = ["Option A", "Option B", "Option C"] as const;
const directions = {
  "Option A": "Connected deck",
  "Option B": "Gauge keys",
  "Option C": "Metric readout",
};
const modes = ["Flush", "Steam", "Water"] as const;
type Mode = typeof modes[number];
type Recipe = FlushValues & { label: string; volume?: number };

const recipes: Record<Mode, Recipe[]> = {
  Flush: [
    { label: "Quick", ...DEFAULT_FLUSH_PRESETS.quick },
    { label: "Standard", ...DEFAULT_FLUSH_PRESETS.standard },
    { label: "Custom", targetTemperature: 85, duration: 15, flow: 4 },
  ],
  Steam: DEFAULT_DRINK_PRESETS.steam,
  Water: [
    ...DEFAULT_DRINK_PRESETS.water,
    { label: "Custom", targetTemperature: 92, duration: 40, volume: 180, flow: 7 },
  ],
};

function capacity(recipe: Recipe) {
  return recipe.volume ?? recipe.duration;
}

function PresetFace({ recipe, mode, option, maximum }: {
  recipe: Recipe;
  mode: Mode;
  option: typeof options[number];
  maximum: number;
}) {
  const { label, targetTemperature, duration, flow, volume } = recipe;
  const metrics = [`${targetTemperature}°`, `${duration}s`,
    volume == null ? `${flow.toFixed(1)}\u00a0mL/s` : `${volume}\u00a0mL`];
  const headline = { Flush: 1, Steam: 0, Water: 2 }[mode];
  const readout = option === "Option C";

  return (
    <>
      <span className="pc-label">{label}</span>
      {readout && <strong>{metrics[headline]}</strong>}
      <span className="pc-details">
        {metrics.map((metric, index) => readout && index === headline ? null : (
          <span key={metric}>{metric}</span>
        ))}
      </span>
      {option === "Option B" && (
        <span className="pc-gauge" aria-hidden="true">
          <span style={{ width: `${100 * capacity(recipe) / maximum}%` }} />
        </span>
      )}
    </>
  );
}

export function PresetCardPrototypesSection() {
  const [view, setView] = useState<typeof options[number] | "Compare all">("Compare all");
  const [mode, setMode] = useState<Mode>("Flush");
  const [selected, setSelected] = useState({ Flush: "Quick", Steam: "Medium", Water: "Medium" });
  const presets = recipes[mode];
  const maximum = Math.max(...presets.map(capacity));

  return (
    <section className="ks__sec pc" id="preset-card-prototypes">
      <div className="ks__sec-head">
        <h2>Preset cards</h2>
        <span className="ks__meta">Brew deck</span>
      </div>
      <div className="pc-controls">
        <div role="group" aria-label="Preset design">
          {([...options, "Compare all"] as const).map((key) => (
            <button type="button" key={key} aria-pressed={view === key} onClick={() => setView(key)}>
              {key}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Brew mode">
          {modes.map((key) => (
            <button type="button" key={key} aria-pressed={mode === key} onClick={() => setMode(key)}>
              {key} ({recipes[key].length}-up)
            </button>
          ))}
        </div>
      </div>
      {options.filter((key) => view === "Compare all" || view === key).map((option) => (
        <article key={option} data-option={option}>
          <h3>{option} · {directions[option]}</h3>
          <div className="pc-row" role="group" aria-label={`${option} · ${mode} presets`}>
            {presets.map((recipe) => (
              <button type="button" key={recipe.label} aria-pressed={selected[mode] === recipe.label}
                onClick={() => setSelected({ ...selected, [mode]: recipe.label })}>
                <PresetFace recipe={recipe} mode={mode} option={option} maximum={maximum} />
              </button>
            ))}
          </div>
        </article>
      ))}
    </section>
  );
}
