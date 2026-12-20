import { useEffect, useState } from "react";
import "./MaintenanceStage.css";

export type MaintenanceScene =
  | "prepare-cafiza"
  | "prepare-water"
  | "cycle"
  | "dump"
  | "flush"
  | "refit"
  | "descale-mix"
  | "descale-position"
  | "descale-run"
  | "descale-rinse";

const BEAT_DURATIONS_MS = [900, 1100, 1100, 1900] as const;
const POSTER_BEAT = 3;

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Stageshow-style looping beat clock:
 * - 4 beats (setup -> action -> result -> payoff hold)
 * - Locks straight to POSTER_BEAT under prefers-reduced-motion
 */
function useStageBeat(scene: MaintenanceScene, active: boolean): number {
  const reduced = prefersReducedMotion();
  const key = `${scene}:${active ? "1" : "0"}`;
  const [state, setState] = useState<{ key: string; beat: number }>(() => ({
    key,
    beat: reduced ? POSTER_BEAT : active ? 2 : 0,
  }));

  const beat = reduced ? POSTER_BEAT : state.key === key ? state.beat : active ? 2 : 0;

  useEffect(() => {
    if (reduced) return;
    const ms = active ? 850 : BEAT_DURATIONS_MS[beat] ?? 1200;
    const id = window.setTimeout(() => {
      setState({
        key,
        beat: active ? (beat === 2 ? 3 : 2) : (beat + 1) % BEAT_DURATIONS_MS.length,
      });
    }, ms);
    return () => window.clearTimeout(id);
  }, [beat, active, key, reduced]);

  return beat;
}

interface MaintenanceStageProps {
  scene: MaintenanceScene;
  /** True while the machine is actively running this step (e.g. espresso/flush/descaling). */
  active?: boolean;
}

export function MaintenanceStage({ scene, active = false }: MaintenanceStageProps) {
  const beat = useStageBeat(scene, active);

  const label = sceneLabel(scene, active);
  const callout = sceneCallout(scene, beat, active);

  return (
    <div className="mstage" role="img" aria-label={label}>
      <svg className="mstage__svg" viewBox="0 0 420 176" aria-hidden="true">
        {(scene === "prepare-cafiza" || scene === "prepare-water" || scene === "refit") && (
          <PrepareScene beat={beat} withCafiza={scene === "prepare-cafiza"} />
        )}
        {scene === "cycle" && <CycleScene beat={beat} active={active} />}
        {scene === "dump" && <DumpScene beat={beat} />}
        {scene === "flush" && <FlushScene beat={beat} active={active} />}
        {scene === "descale-mix" && <DescaleMixScene beat={beat} />}
        {(scene === "descale-position" || scene === "descale-run") && (
          <DescaleRunScene beat={beat} active={active || scene === "descale-run"} />
        )}
        {scene === "descale-rinse" && <DescaleRinseScene beat={beat} active={active} />}
      </svg>

      <div className={`mstage__callout ${callout.visible ? "mstage__callout--on" : ""}`}>
        <span className={`mstage__callout-dot ${callout.dotClass}`} aria-hidden="true" />
        <span>{callout.text}</span>
      </div>
    </div>
  );
}

function PrepareScene({ beat, withCafiza }: { beat: number; withCafiza: boolean }) {
  const basketIn = beat >= 1;
  const powderIn = withCafiza && beat >= 1;
  const locked = beat >= 2;
  const portafilterY = locked ? -30 : 0;

  return (
    <g>
      {/* DE1 group head silhouette */}
      <rect className="mstage__body" x="148" y="18" width="124" height="36" rx="6" />
      <rect className="mstage__metal" x="172" y="54" width="76" height="16" rx="2" />
      <line className="mstage__line" x1="180" y1="62" x2="240" y2="62" />

      {/* Portafilter assembly */}
      <g
        className="mstage__move"
        style={{ transform: `translateY(${portafilterY}px)` }}
      >
        {/* Handle */}
        <rect className="mstage__handle" x="242" y="106" width="96" height="14" rx="7" />
        <rect className="mstage__metal" x="234" y="109" width="12" height="8" rx="2" />
        {/* Portafilter basket holder */}
        <path className="mstage__metal" d="M174 100 H246 V120 C246 131 236 138 224 138 H196 C184 138 174 131 174 120 Z" />
        {/* Blind basket (solid bottom, no holes) */}
        <g
          className="mstage__move"
          style={{
            transform: `translateY(${basketIn ? 0 : -18}px)`,
            opacity: basketIn ? 1 : 0.45,
          }}
        >
          <path className="mstage__body" d="M180 100 H240 V118 C240 124 235 128 228 128 H192 C185 128 180 124 180 118 Z" />
          <line className="mstage__line" x1="176" y1="100" x2="244" y2="100" />
          {/* Optional 3 g Cafiza mound */}
          {withCafiza && (
            <path
              className="mstage__fade mstage__accent-fill"
              d="M197 125 Q210 113 223 125 Z"
              style={{
                opacity: powderIn ? 0.85 : 0,
                transform: `translateY(${powderIn ? 0 : -10}px)`,
              }}
            />
          )}
        </g>
      </g>

      {/* Lock indicator arcs on group head when locked */}
      <g className="mstage__fade" style={{ opacity: locked ? 1 : 0 }}>
        <path className="mstage__accent-stroke" d="M156 84 A56 14 0 0 0 176 92" />
        <polygon className="mstage__accent-fill" points="178,92 171,88 172,95" />
      </g>
    </g>
  );
}

function CycleScene({ beat, active }: { beat: number; active: boolean }) {
  const pressed = active || beat >= 1;
  const activeBars = active ? (beat === 2 ? 3 : 5) : beat === 0 ? 0 : beat === 1 ? 2 : beat === 2 ? 4 : 5;
  const barHeights = [46, 56, 52, 58, 48];

  return (
    <g>
      {/* Left: DE1 group head controller face */}
      <rect className="mstage__body" x="52" y="28" width="136" height="108" rx="12" />
      <line className="mstage__line" x1="52" y1="76" x2="188" y2="76" />
      {/* 5 tactile buttons: Espresso (top-left, highlighted), Steam, Water, Flush, Stop */}
      <g className="mstage__move" style={{ transform: `scale(${pressed ? 0.94 : 1})` }}>
        <rect
          className={pressed ? "mstage__accent-fill" : "mstage__metal"}
          x="68"
          y="40"
          width="42"
          height="24"
          rx="6"
        />
      </g>
      {/* Press halo ring */}
      <circle
        className="mstage__fade mstage__accent-stroke"
        cx="89"
        cy="52"
        r="17"
        style={{ opacity: pressed ? 0.45 : 0, transform: `scale(${pressed ? 1.08 : 0.85})` }}
      />
      <rect className="mstage__muted-fill" x="122" y="40" width="50" height="24" rx="6" />
      <rect className="mstage__muted-fill" x="68" y="88" width="32" height="24" rx="6" />
      <rect className="mstage__muted-fill" x="106" y="88" width="32" height="24" rx="6" />
      <rect className="mstage__muted-fill" x="144" y="88" width="28" height="24" rx="6" />

      {/* Right: 5 pressure pulse bars (Forward Flush x5) */}
      <g>
        <line className="mstage__line" x1="226" y1="104" x2="366" y2="104" />
        {barHeights.map((h, i) => {
          const lit = i < activeBars;
          const x = 234 + i * 26;
          return (
            <g key={i}>
              <rect className="mstage__muted-fill" x={x} y={104 - h} width="16" height={h} rx="3" opacity="0.35" />
              <rect
                className="mstage__scale-y mstage__pressure-bar"
                x={x}
                y={104 - h}
                width="16"
                height={h}
                rx="3"
                style={{
                  transform: `scaleY(${lit ? 1 : 0.08})`,
                  opacity: lit ? 1 : 0,
                }}
              />
            </g>
          );
        })}
        <text className="mstage__tick" x="226" y="122">5 pressure pulses</text>
      </g>
    </g>
  );
}

function DumpScene({ beat }: { beat: number }) {
  const tilted = beat === 1;
  const rinsing = beat === 2;
  const clean = beat >= 3;

  return (
    <g>
      {/* Basin line */}
      <line className="mstage__line" x1="88" y1="142" x2="332" y2="142" />

      {/* Rinse tap stream (beat 2) */}
      <g className="mstage__fade" style={{ opacity: rinsing ? 1 : 0 }}>
        <rect className="mstage__metal" x="196" y="14" width="28" height="16" rx="4" />
        <line className="mstage__water-line mstage__stream" x1="210" y1="32" x2="210" y2="82" />
      </g>

      {/* Portafilter tilting to dump then leveling for rinse */}
      <g
        className="mstage__move"
        style={{
          transform: tilted
            ? "translate(-10px, 6px) rotate(-36deg)"
            : "translate(0px, 0px) rotate(0deg)",
        }}
      >
        <rect className="mstage__handle" x="236" y="88" width="84" height="13" rx="6.5" />
        <path className="mstage__metal" d="M174 82 H238 V100 C238 110 229 116 218 116 H194 C183 116 174 110 174 100 Z" />
        <path className="mstage__body" d="M180 82 H232 V98 C232 103 227 107 221 107 H191 C185 107 180 103 180 98 Z" />
      </g>

      {/* Soapy dump stream (beat 1) */}
      <g className="mstage__fade" style={{ opacity: tilted ? 1 : 0 }}>
        <line className="mstage__solution-line mstage__stream" x1="168" y1="104" x2="156" y2="138" />
        <line className="mstage__solution-line mstage__stream" x1="176" y1="106" x2="168" y2="138" />
      </g>

      {/* Clean check dot (beat 3 poster) */}
      <g className="mstage__fade" style={{ opacity: clean ? 1 : 0, transform: `scale(${clean ? 1 : 0.8})` }}>
        <circle className="mstage__ok-fill" cx="206" cy="54" r="12" />
        <path
          d="M201 54 L204.5 57.5 L211.5 50.5"
          fill="none"
          stroke="hsl(var(--content-on-accent))"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </g>
  );
}

function FlushScene({ beat, active }: { beat: number; active: boolean }) {
  const flowing = active || beat >= 1;
  const level = active ? (beat === 2 ? 0.55 : 0.72) : beat === 0 ? 0.1 : beat === 1 ? 0.35 : beat === 2 ? 0.6 : 0.75;

  return (
    <g>
      {/* Open DE1 group head (no portafilter) */}
      <rect className="mstage__body" x="148" y="16" width="124" height="32" rx="6" />
      <rect className="mstage__metal" x="174" y="48" width="72" height="14" rx="2" />

      {/* Steady clear water stream */}
      <g className="mstage__fade" style={{ opacity: flowing ? 1 : 0 }}>
        <line className="mstage__water-line mstage__stream" x1="202" y1="64" x2="202" y2="128" />
        <line className="mstage__water-line mstage__stream" x1="210" y1="64" x2="210" y2="128" />
        <line className="mstage__water-line mstage__stream" x1="218" y1="64" x2="218" y2="128" />
      </g>

      {/* Catch cup / drip tray */}
      <path className="mstage__body" d="M168 108 H252 L246 146 C245 151 241 154 236 154 H184 C179 154 175 151 174 146 Z" />
      <rect
        className="mstage__scale-y mstage__water"
        x="176"
        y="116"
        width="68"
        height="34"
        rx="4"
        style={{ transform: `scaleY(${level})` }}
      />
    </g>
  );
}

function DescaleMixScene({ beat }: { beat: number }) {
  const filled = beat >= 1;
  const mixed = beat >= 2;

  return (
    <g>
      {/* DE1 water tank outline */}
      <rect className="mstage__body" x="136" y="40" width="148" height="106" rx="10" />
      {/* 1 L target line */}
      <line className="mstage__line" x1="288" y1="74" x2="298" y2="74" />
      <text className="mstage__tick" x="302" y="77">1 L</text>

      {/* Water / descaler solution fill */}
      <rect
        className={`mstage__scale-y ${mixed ? "mstage__solution" : "mstage__water"}`}
        x="140"
        y="74"
        width="140"
        height="68"
        rx="6"
        style={{ transform: `scaleY(${filled ? 1 : 0.08})`, opacity: filled ? 0.3 : 0 }}
      />

      {/* Descaler pour indicator (beat 2) */}
      <g
        className="mstage__fade"
        style={{
          opacity: beat === 2 ? 1 : 0,
          transform: `translateY(${beat === 2 ? 0 : -8}px)`,
        }}
      >
        <rect className="mstage__metal" x="192" y="12" width="36" height="18" rx="4" />
        <line className="mstage__solution-line mstage__stream" x1="210" y1="32" x2="210" y2="72" />
      </g>
    </g>
  );
}

function DescaleRunScene({ beat, active }: { beat: number; active: boolean }) {
  const bowlPlaced = active || beat >= 1;
  const flowing = active || beat >= 2;

  return (
    <g transform="translate(-26 0)">
      {/* DE1 front silhouette: group head (left) + steam wand (right) */}
      <rect className="mstage__body" x="108" y="16" width="196" height="32" rx="6" />
      <rect className="mstage__metal" x="136" y="48" width="66" height="14" rx="2" />
      {/* Steam wand angled over catch bowl */}
      <path className="mstage__ink" d="M272 48 L272 72 L252 96" />

      {/* Alternating flow streams from group head & steam wand */}
      <g className="mstage__fade" style={{ opacity: flowing ? 1 : 0 }}>
        <line className="mstage__solution-line mstage__stream" x1="164" y1="64" x2="164" y2="122" />
        <line className="mstage__solution-line mstage__stream" x1="174" y1="64" x2="174" y2="122" />
        <line className="mstage__water-line mstage__stream" x1="250" y1="98" x2="246" y2="122" />
      </g>

      {/* Wide heat-safe catch bowl spanning under both group head & steam wand */}
      <g
        className="mstage__move"
        style={{
          transform: `translateX(${bowlPlaced ? 0 : 48}px)`,
          opacity: bowlPlaced ? 1 : 0.35,
        }}
      >
        <path className="mstage__body" d="M126 112 H286 L276 148 C274 153 269 156 263 156 H149 C143 156 138 153 136 148 Z" />
        <rect
          className="mstage__scale-y mstage__solution"
          x="138"
          y="124"
          width="136"
          height="28"
          rx="4"
          style={{ transform: `scaleY(${flowing ? 0.78 : 0.1})`, opacity: flowing ? 0.3 : 0 }}
        />
      </g>
    </g>
  );
}

function DescaleRinseScene({ beat, active }: { beat: number; active: boolean }) {
  const tankFilled = active || beat >= 1;
  const flushing = active || beat >= 2;
  const clear = !active && beat >= 3;

  return (
    <g>
      {/* Left: Refilled fresh water tank */}
      <rect className="mstage__body" x="56" y="42" width="96" height="96" rx="8" />
      <rect
        className="mstage__scale-y mstage__water"
        x="60"
        y="60"
        width="88"
        height="74"
        rx="5"
        style={{ transform: `scaleY(${tankFilled ? 1 : 0.12})`, opacity: tankFilled ? 0.28 : 0 }}
      />
      <text className="mstage__tick" x="72" y="152">Fresh water</text>

      {/* Connector arrow */}
      <line className="mstage__line" x1="168" y1="90" x2="196" y2="90" />
      <polygon className="mstage__muted-fill" points="200,90 193,86 193,94" />

      {/* Right: Open group head flushing clear */}
      <rect className="mstage__body" x="218" y="20" width="116" height="28" rx="6" />
      <rect className="mstage__metal" x="244" y="48" width="64" height="12" rx="2" />
      <g className="mstage__fade" style={{ opacity: flushing ? 1 : 0 }}>
        <line className="mstage__water-line mstage__stream" x1="272" y1="62" x2="272" y2="118" />
        <line className="mstage__water-line mstage__stream" x1="280" y1="62" x2="280" y2="118" />
      </g>
      <path className="mstage__body" d="M236 108 H316 L310 140 C309 144 306 146 302 146 H250 C246 146 243 144 242 140 Z" />

      {/* Clear check badge */}
      <g className="mstage__fade" style={{ opacity: clear ? 1 : 0 }}>
        <circle className="mstage__ok-fill" cx="348" cy="48" r="11" />
        <path
          d="M343.5 48 L346.5 51 L353 44.5"
          fill="none"
          stroke="hsl(var(--content-on-accent))"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </g>
  );
}

function sceneLabel(scene: MaintenanceScene, active: boolean): string {
  switch (scene) {
    case "prepare-cafiza":
      return "Diagram: place blind basket with 3 g Cafiza into portafilter and lock into group head";
    case "prepare-water":
    case "refit":
      return "Diagram: place clean blind basket into portafilter and lock into group head";
    case "cycle":
      return active
        ? "Diagram: running five pressure pulses on the group head"
        : "Diagram: press the espresso button on the group head to run five pressure pulses";
    case "dump":
      return "Diagram: unlock portafilter, dump cleaning water, and rinse the basket";
    case "flush":
      return "Diagram: flush clear water from the open group head into a catch cup";
    case "descale-mix":
      return "Diagram: fill water tank to 1 liter and mix in descaler solution";
    case "descale-position":
    case "descale-run":
      return "Diagram: place a wide heat-safe bowl beneath both the group head and steam wand";
    case "descale-rinse":
      return "Diagram: refill tank with fresh water and flush the group head until clear";
  }
}

function sceneCallout(
  scene: MaintenanceScene,
  beat: number,
  active: boolean,
): { visible: boolean; text: string; dotClass: string } {
  switch (scene) {
    case "prepare-cafiza":
      return beat >= 2
        ? { visible: true, text: "3 g Cafiza • Locked", dotClass: "" }
        : { visible: beat >= 1, text: "Blind basket + 3 g", dotClass: "" };
    case "prepare-water":
    case "refit":
      return beat >= 2
        ? { visible: true, text: "Water only • Locked", dotClass: "" }
        : { visible: beat >= 1, text: "Clean blind basket", dotClass: "" };
    case "cycle":
      return active
        ? { visible: true, text: "Running ×5 pulses", dotClass: "mstage__callout-dot--pressure" }
        : beat >= 2
          ? { visible: true, text: "Forward Flush ×5", dotClass: "mstage__callout-dot--pressure" }
          : { visible: beat >= 1, text: "Press espresso", dotClass: "" };
    case "dump":
      return beat >= 3
        ? { visible: true, text: "Dumped & rinsed", dotClass: "mstage__callout-dot--ok" }
        : beat === 2
          ? { visible: true, text: "Rinse basket", dotClass: "" }
          : { visible: beat >= 1, text: "Dump water", dotClass: "mstage__callout-dot--warn" };
    case "flush":
      return active
        ? { visible: true, text: "Flushing group…", dotClass: "" }
        : { visible: beat >= 1, text: "Open group • Clear water", dotClass: "" };
    case "descale-mix":
      return beat >= 2
        ? { visible: true, text: "1 L + descaler", dotClass: "mstage__callout-dot--warn" }
        : { visible: beat >= 1, text: "1 L water", dotClass: "" };
    case "descale-position":
    case "descale-run":
      return active
        ? { visible: true, text: "Descaling…", dotClass: "mstage__callout-dot--warn" }
        : beat >= 1
          ? { visible: true, text: "Group + steam wand", dotClass: "mstage__callout-dot--warn" }
          : { visible: false, text: "", dotClass: "" };
    case "descale-rinse":
      return active
        ? { visible: true, text: "Flushing fresh water…", dotClass: "" }
        : beat >= 3
          ? { visible: true, text: "Fresh water • Clear", dotClass: "mstage__callout-dot--ok" }
          : { visible: beat >= 1, text: "Refill & flush", dotClass: "" };
  }
}
