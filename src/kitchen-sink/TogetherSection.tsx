import { useState } from "react";
import type { TracePoint } from "../api/useShotTrace";
import { BackButton } from "../components/ui/BackButton";
import { ChevronLeftIcon } from "../components/ui/icons";
import { InUseBadge } from "../components/ui/InUseBadge";
import { NumberSlider } from "../components/ui/NumberSlider";
import { ShotChart } from "../components/ui/ShotChart";
import { Stepper } from "../components/ui/Stepper";

const TOGETHER_TRACE: TracePoint[] = [
  { t: 0, pressure: 0.3, flow: 4.0, weightFlow: 0, targetPressure: 2.0, targetFlow: 4.0 },
  { t: 6, pressure: 2.0, flow: 2.8, weightFlow: 0.2, targetPressure: 2.0, targetFlow: 4.0 },
  { t: 12, pressure: 8.8, flow: 1.8, weightFlow: 1.2, targetPressure: 8.5, targetFlow: 2.0 },
  { t: 22, pressure: 7.1, flow: 2.2, weightFlow: 1.8, targetPressure: 7.0, targetFlow: 2.2 },
  { t: 30, pressure: 5.5, flow: 2.5, weightFlow: 2.1, targetPressure: 5.5, targetFlow: 2.2 },
];

export function TogetherSection() {
  const [backStyle, setBackStyle] = useState<"A" | "C" | "current">("A");
  const [dose, setDose] = useState(18.5);
  const [yieldTarget, setYieldTarget] = useState(37.0);
  const [temp, setTemp] = useState(93);
  const [savedNote, setSavedNote] = useState("Sweet bergamot finish, slightly fast on the tail.");

  return (
    <section id="together" className="ks__sec">
      <div className="ks__sec-head">
        <h2>In Context</h2>
        <div className="seg" role="group" aria-label="Back button style in context">
          <button
            type="button"
            className={`seg__b ${backStyle === "A" ? "seg__b--on" : ""}`}
            aria-pressed={backStyle === "A"}
            onClick={() => setBackStyle("A")}
          >
            Back A (Borderless)
          </button>
          <button
            type="button"
            className={`seg__b ${backStyle === "C" ? "seg__b--on" : ""}`}
            aria-pressed={backStyle === "C"}
            onClick={() => setBackStyle("C")}
          >
            Back C (Icon well)
          </button>
          <button
            type="button"
            className={`seg__b ${backStyle === "current" ? "seg__b--on" : ""}`}
            aria-pressed={backStyle === "current"}
            onClick={() => setBackStyle("current")}
          >
            Current
          </button>
        </div>
      </div>

      <div className="ks__together">
        <div className="ks__together-head">
          <div className="ks__row">
            {backStyle === "current" ? (
              <BackButton onClick={() => {}}>All Shots</BackButton>
            ) : (
              <div data-option={backStyle}>
                <button type="button" className="tp-back" onClick={() => {}}>
                  <span><ChevronLeftIcon /></span>
                  All Shots
                </button>
              </div>
            )}
            <div>
              <h3 className="detail__h" style={{ margin: 0 }}>
                Sey — Finca El Paraíso Pink Bourbon
              </h3>
              <span className="row__sub num">Today 08:14 · 18.5g → 37.0g · 30s · 1:2.0</span>
            </div>
          </div>
          <InUseBadge />
        </div>

        <div className="ks__together-body">
          <div className="ks__chart-frame">
            <ShotChart trace={TOGETHER_TRACE} label="Shot telemetry" showLegend />
          </div>

          <div className="ks__row">
            <Stepper
              label="Next dose"
              value={`${dose.toFixed(1)} g`}
              less="Lower dose"
              more="Raise dose"
              onLess={() => setDose((d) => Math.max(5, Number((d - 0.5).toFixed(1))))}
              onMore={() => setDose((d) => Math.min(30, Number((d + 0.5).toFixed(1))))}
            />
            <Stepper
              label="Next yield"
              value={`${yieldTarget.toFixed(1)} g`}
              less="Lower yield"
              more="Raise yield"
              onLess={() => setYieldTarget((y) => Math.max(10, Number((y - 1).toFixed(1))))}
              onMore={() => setYieldTarget((y) => Math.min(100, Number((y + 1).toFixed(1))))}
              ruled
            />
          </div>

          <NumberSlider
            label="Brew temperature"
            unit="°C"
            variant="field"
            value={temp}
            range={{ min: 85, max: 98, step: 0.5, places: 1 }}
            onCommit={(v, settled) => {
              setTemp(v);
              settled();
            }}
          />

          <div className="field field--stack">
            <label className="field__label" htmlFor="ks-together-note">
              <span className="row__title">Tasting notes</span>
            </label>
            <textarea
              id="ks-together-note"
              className="notes"
              value={savedNote}
              onChange={(e) => setSavedNote(e.target.value)}
            />
          </div>

          <div className="actions">
            <button type="button" className="btn">
              Apply recipe to next shot
            </button>
            <button type="button" className="btn btn--quiet">
              Discard changes
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
