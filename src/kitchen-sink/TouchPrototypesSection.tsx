import { useRef, useState, type PointerEvent } from "react";
import { clamp } from "../components/nudge";
import { ChevronLeftIcon } from "../components/ui/icons";
import "./TouchPrototypes.css";

const options = ["A", "B", "C"] as const;
type Option = (typeof options)[number];
const names = {
  A: "Borderless link · Recessed channel",
  B: "Control tile · Full-height fill",
  C: "Icon well · Precision ruler",
};
const shot = "Sey — Finca El Paraíso Pink Bourbon";

function ShotHeader() {
  const [list, setList] = useState(false);
  return (
    <div className="tp-shot">
      <button type="button" className={list ? "tp-open" : "tp-back"} onClick={() => setList(!list)}>
        {list ? shot : (
          <>
            <span><ChevronLeftIcon /></span>
            All Shots
          </>
        )}
      </button>
      <div>
        <h3 className="detail__h">{list ? "All Shots" : shot}</h3>
        <time dateTime="08:14">Today 08:14</time>
      </div>
    </div>
  );
}

function TouchSlider({ option, label, unit, min, max, value, onChange }: {
  option: Option;
  label: string;
  unit: string;
  min: number;
  max: number;
  value: number;
  onChange: (next: number) => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const start = useRef(value);
  const percent = 100 * (value - min) / (max - min);
  const display = value === 0 ? "Off" : `${value} ${unit}`;
  const readout = (
    <span className="tp-readout">
      <span>{label}</span>
      <strong>{display}</strong>
    </span>
  );

  function scrub(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || !track.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const { left, width } = track.current.getBoundingClientRect();
    const fraction = clamp((event.clientX - left) / width, 0, 1);
    onChange(Math.round(min + fraction * (max - min)));
  }

  return (
    <div
      className="tp-slider"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={display}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        start.current = value;
        event.currentTarget.setPointerCapture(event.pointerId);
        scrub(event);
      }}
      onPointerMove={scrub}
      onPointerUp={scrub}
      onPointerCancel={(event) => {
        if (event.isPrimary) onChange(start.current);
      }}
      onKeyDown={(event) => {
        const keys = new Map([
          ["ArrowLeft", value - 1], ["ArrowDown", value - 1],
          ["ArrowRight", value + 1], ["ArrowUp", value + 1],
          ["Home", min], ["End", max],
        ]);
        const next = keys.get(event.key);
        if (next === undefined) return;
        event.preventDefault();
        onChange(clamp(next, min, max));
      }}
    >
      {option !== "B" && readout}
      <div className="tp-track" ref={track} aria-hidden="true">
        {option === "B" ? (
          <>
            {readout}
            <span className="tp-overlay" style={{ clipPath: `inset(0 ${100 - percent}% 0 0)` }}>
              {readout}
            </span>
          </>
        ) : (
          <>
            <span className="tp-fill" style={{ width: `${percent}%` }} />
            {option === "C" && <span className="tp-ticks"><i /><i /><i /></span>}
            <span className="tp-thumb" style={{ left: `${percent}%` }} />
          </>
        )}
      </div>
    </div>
  );
}

export function TouchPrototypesSection() {
  const [selected, select] = useState<Option | "all">("all");
  const [steam, setSteam] = useState(150);
  const [flush, setFlush] = useState(5);

  return (
    <section id="touch-prototypes" className="ks__sec tp">
      <div className="ks__sec-head">
        <h2>Touch prototypes</h2>
        <span className="ks__meta">BackButton &amp; NumberSlider</span>
      </div>
      <div className="tp-picker" role="group" aria-label="Touch prototypes">
        {([...options, "all"] as const).map((key) => (
          <button key={key} type="button" aria-pressed={selected === key} onClick={() => select(key)}>
            {key === "all" ? "Compare all" : `Option ${key}`}
          </button>
        ))}
      </div>
      <div className="tp-grid">
        {options.filter((key) => selected === "all" || key === selected).map((option) => (
          <article className={`tp-example tp-${option}`} key={option} aria-label={`Option ${option}`}>
            <div className="tp-name">{option} · {names[option]}</div>
            <ShotHeader />
            <div className="tp-settings">
              <TouchSlider option={option} label="Steam temperature" unit="°C"
                min={130} max={165} value={steam} onChange={setSteam} />
              <TouchSlider option={option} label="Flush timer" unit="s"
                min={0} max={20} value={flush} onChange={setFlush} />
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
