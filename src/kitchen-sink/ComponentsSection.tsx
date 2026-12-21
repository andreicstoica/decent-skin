import { useState } from "react";
import type { TracePoint } from "../api/useShotTrace";
import { BackButton } from "../components/ui/BackButton";
import { InUseBadge } from "../components/ui/InUseBadge";
import { NumberPadModal } from "../components/ui/NumberPadModal";
import { NumberSlider } from "../components/ui/NumberSlider";
import { ProgressBar } from "../components/ui/ProgressBar";
import { ProfileGraph, ProfileSpark, type Step } from "../components/ui/ProfileSpark";
import { ShotChart } from "../components/ui/ShotChart";
import { NumberStepper, Stepper } from "../components/ui/Stepper";
import { UpdateRow } from "../components/ui/UpdateRow";

const SAMPLE_STEPS: Step[] = [
  { name: "Preinfusion", pump: "flow", seconds: 8, flow: 4.0, temperature: 93 },
  { name: "Bloom", pump: "pressure", seconds: 10, pressure: 2.0, temperature: 93 },
  { name: "Decline", pump: "pressure", seconds: 22, pressure: 8.5, temperature: 93 },
];

const SAMPLE_TRACE: TracePoint[] = [
  { t: 0, pressure: 0.4, flow: 3.8, weightFlow: 0, targetPressure: 2.0, targetFlow: 4.0 },
  { t: 5, pressure: 2.0, flow: 3.2, weightFlow: 0.1, targetPressure: 2.0, targetFlow: 4.0 },
  { t: 10, pressure: 8.6, flow: 1.9, weightFlow: 1.1, targetPressure: 8.5, targetFlow: 2.2 },
  { t: 18, pressure: 7.4, flow: 2.1, weightFlow: 1.6, targetPressure: 7.5, targetFlow: 2.2 },
  { t: 28, pressure: 5.8, flow: 2.4, weightFlow: 2.0, targetPressure: 6.0, targetFlow: 2.2 },
];

export function ComponentsSection() {
  const [dose, setDose] = useState(18.0);
  const [grind, setGrind] = useState(2.4);
  const [steamTemp, setSteamTemp] = useState(150);
  const [flushSec, setFlushSec] = useState(5);
  const [padOpen, setPadOpen] = useState(false);
  const [checking, setChecking] = useState(false);

  return (
    <section id="components" className="ks__sec">
      <div className="ks__sec-head">
        <h2>Components</h2>
        <span className="ks__meta">src/components/ui</span>
      </div>

      <div className="ks__ledger">
        <div className="ks__ledger-row">
          <div className="ks__ledger-key">
            <span className="ks__ledger-name">BackButton</span>
            <span className="ks__meta">maxLabelChars: 24</span>
          </div>
          <div className="ks__ledger-stage">
            <div className="ks__row">
              <BackButton onClick={() => {}}>All Shots</BackButton>
              <BackButton disabled onClick={() => {}}>
                All Saved Shot History
              </BackButton>
            </div>
          </div>
        </div>

        <div className="ks__ledger-row">
          <div className="ks__ledger-key">
            <span className="ks__ledger-name">InUseBadge</span>
            <span className="ks__meta">Loaded state label</span>
          </div>
          <div className="ks__ledger-stage">
            <div className="ks__row">
              <span className="row__title">Blooming Espresso</span>
              <InUseBadge />
              <button type="button" className="btn btn--quiet btn--compact">
                Details
              </button>
            </div>
          </div>
        </div>

        <div className="ks__ledger-row">
          <div className="ks__ledger-key">
            <span className="ks__ledger-name">Stepper &amp; NumberPadModal</span>
            <span className="ks__meta">Tap dose value or trigger</span>
          </div>
          <div className="ks__ledger-stage">
            <div className="ks__row ks__row--end">
              <Stepper
                label="Dose"
                value={`${dose.toFixed(1)} g`}
                less="Lower dose"
                more="Raise dose"
                onLess={() => setDose((v) => Math.max(5, Number((v - 0.5).toFixed(1))))}
                onMore={() => setDose((v) => Math.min(30, Number((v + 0.5).toFixed(1))))}
                onTapValue={() => setPadOpen(true)}
              />
              <NumberStepper
                label="Grind"
                value={grind}
                range={{ min: 0, max: 10, step: 0.1, places: 1 }}
                onCommit={(n, settled) => {
                  setGrind(n);
                  settled();
                }}
                ruled
              />
              <NumberStepper
                label="Disabled"
                value={undefined}
                range={{ min: 80, max: 98, step: 1, places: 0 }}
                disabled
                onCommit={(_, settled) => settled()}
                ruled
              />
              <button type="button" className="btn btn--quiet" onClick={() => setPadOpen(true)}>
                Open keypad ({dose.toFixed(1)} g)
              </button>
            </div>
            {padOpen && (
              <NumberPadModal
                title="Dose"
                unit="g"
                initial={dose}
                min={5}
                max={30}
                presets={[
                  { label: "18g", value: 18 },
                  { label: "20g", value: 20 },
                  { label: "+0.5", delta: 0.5 },
                ]}
                onApply={(v) => {
                  setDose(v);
                  setPadOpen(false);
                }}
                onClose={() => setPadOpen(false)}
              />
            )}
          </div>
        </div>

        <div className="ks__ledger-row">
          <div className="ks__ledger-key">
            <span className="ks__ledger-name">NumberSlider</span>
            <span className="ks__meta">Field · Zero label · Disabled</span>
          </div>
          <div className="ks__ledger-stage">
            <NumberSlider
              label="Steam temperature"
              unit="°C"
              variant="field"
              value={steamTemp}
              defaultValue={150}
              range={{ min: 130, max: 165, step: 1, places: 0 }}
              onCommit={(v, settled) => {
                setSteamTemp(v);
                settled();
              }}
            />
            <NumberSlider
              label="Flush timer"
              unit="s"
              variant="field"
              zeroLabel="Off"
              value={flushSec}
              range={{ min: 0, max: 20, step: 1, places: 0 }}
              onCommit={(v, settled) => {
                setFlushSec(v);
                settled();
              }}
            />
            <NumberSlider
              label="Offline machine"
              unit="°C"
              variant="field"
              value={undefined}
              range={{ min: 80, max: 98, step: 1, places: 0 }}
              disabled
              onCommit={(_, settled) => settled()}
            />
          </div>
        </div>

        <div className="ks__ledger-row">
          <div className="ks__ledger-key">
            <span className="ks__ledger-name">ProgressBar</span>
            <span className="ks__meta">Goal · Low · Urgent · Marker</span>
          </div>
          <div className="ks__ledger-stage">
            <ProgressBar label="Shots since clean" value="32 / 50" fraction={32 / 50} />
            <ProgressBar label="13% full" value="9 / 70 mm" fraction={9 / 70} marker={5 / 70} tone="low" />
            <ProgressBar label="Cleaning due" value="50 / 50" fraction={1} tone="urgent" />
          </div>
        </div>

        <div className="ks__ledger-row">
          <div className="ks__ledger-key">
            <span className="ks__ledger-name">UpdateRow</span>
            <span className="ks__meta">Idle · Checking · Error</span>
          </div>
          <div className="ks__ledger-stage">
            <UpdateRow
              title="Cubby skin"
              description="Checks for and installs available skin updates."
              actions={
                <button
                  type="button"
                  className="btn btn--quiet btn--compact"
                  aria-disabled={checking || undefined}
                  onClick={() => setChecking((c) => !c)}
                >
                  Check now
                </button>
              }
            >
              {checking ? (
                <span className="status-shimmer">Checking GitHub releases…</span>
              ) : (
                "Up to date (v0.1.25)"
              )}
            </UpdateRow>
            <UpdateRow
              title="Plugin updates"
              description="De1App and gateway plugins."
              actions={
                <button type="button" className="btn btn--quiet btn--compact">
                  Retry
                </button>
              }
            >
              <span className="err" style={{ margin: 0 }}>
                Could not reach update server: network timeout after 10 sec.
              </span>
            </UpdateRow>
          </div>
        </div>

        <div className="ks__ledger-row">
          <div className="ks__ledger-key">
            <span className="ks__ledger-name">ProfileSpark &amp; ProfileGraph</span>
            <span className="ks__meta">Populated · Empty · Full graph</span>
          </div>
          <div className="ks__ledger-stage">
            <div className="ks__split--wide ks__split">
              <ProfileGraph steps={SAMPLE_STEPS} label="Blooming Espresso targets" />
              <div className="ks__stack">
                <span className="lbl">List sparklines</span>
                <div className="ks__row">
                  <ProfileSpark steps={SAMPLE_STEPS} />
                  <ProfileSpark steps={[]} />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="ks__ledger-row">
          <div className="ks__ledger-key">
            <span className="ks__ledger-name">ShotChart</span>
            <span className="ks__meta">Live / saved telemetry</span>
          </div>
          <div className="ks__ledger-stage">
            <div className="ks__chart-frame">
              <ShotChart
                trace={SAMPLE_TRACE}
                label="Sample shot trace"
                showLegend
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
