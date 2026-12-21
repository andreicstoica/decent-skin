import { memo, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { TracePoint } from "../../api/useShotTrace";
import { finite, profilePlan, targetBars, targetTrace, timeSpan, yDomain, type GraphProfile } from "../shotGraph";

const PAD = { top: 14, right: 16, bottom: 22, left: 30 };
const SERIES = [
  { key: "pressure", target: "targetPressure", color: "hsl(var(--chart-pressure))", label: "Pressure" },
  { key: "flow", target: "targetFlow", color: "hsl(var(--chart-flow))", label: "Flow" },
  { key: "weightFlow", target: null, color: "hsl(var(--chart-weight))", label: "Weight flow" },
] as const;
type SeriesKey = (typeof SERIES)[number]["key" | "target"] & string;
const EMPTY: TracePoint[] = [];

/** True pixel size: strokes and labels never scale unevenly. */
function useElementSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.clientWidth > 0 || el.clientHeight > 0) {
      setSize({ width: el.clientWidth, height: el.clientHeight });
    }
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}

function tickStep(span: number, count: number) {
  const raw = span / count;
  const decade = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 5, 10].find((m) => m * decade >= raw) ?? 10) * decade;
}

interface ShotChartProps {
  trace: TracePoint[];
  label?: string;
  live?: boolean;
  profile?: GraphProfile;
  ghost?: TracePoint[];
  /** Captured once before a live pull; elapsed data can only extend it. */
  liveHorizon?: number;
  controls?: ReactNode;
  showLegend?: boolean;
}

export const ShotChart = memo(function ShotChart({ trace, label = "Live shot trace", live = false, profile, ghost = EMPTY, liveHorizon, controls, showLegend = false }: ShotChartProps) {
  const [ref, { width, height }] = useElementSize<HTMLDivElement>();
  const clipId = useId();
  const descriptionId = useId();
  const plan = useMemo(() => profilePlan(profile), [profile]);
  const targets = useMemo(() => targetTrace(trace, profile), [trace, profile]);
  // Plans are an idle preview, not a prediction superimposed on a live shot.
  // Live targets follow actual frame timing and reported transition setpoints.
  const planned = !live && trace.length === 0 ? plan.targets : [];
  const domain = yDomain([trace.map(({ targetPressure: _p, targetFlow: _f, ...point }) => point), targets, ghost], planned.map((p) => p.value));
  const yStep = domain.max - domain.min <= 16 ? 2 : tickStep(domain.max - domain.min, 6);
  const { min, max } = domain;
  const lastTime = (points: TracePoint[]) => points.reduce((last, p) => finite(p.t) ? Math.max(last, p.t) : last, 0);
  const last = Math.max(lastTime(trace), lastTime(ghost));
  const span = live
    ? timeSpan(last, liveHorizon)
    : trace.length > 0
      ? Math.max(1, last)
      : timeSpan(Math.max(plan.duration, last), liveHorizon);
  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const plotH = Math.max(0, height - PAD.top - PAD.bottom);
  const xStep = tickStep(span, Math.max(2, Math.min(8, Math.floor(plotW / 45))));
  const x = (t: number) => PAD.left + (t / span) * plotW;
  const y = (v: number) => PAD.top + plotH - ((Math.max(min, v) - min) / (max - min)) * plotH;

  const labels: { left: number; top: number; width: number; text: string; color: string }[] = [];
  for (const { start, end, key, value } of targetBars(targets)) {
    const pressure = key === "targetPressure";
    const text = `${Number(value.toFixed(2))} ${pressure ? "bar" : "mL/s"}`;
    const left = x(start) + 5;
    const width = text.length * 8 + 6;
    if (left + width > x(end)) continue;
    for (const top of [y(value) - 10, y(value) + 21]) {
      if (top < PAD.top + 11 || top > height - PAD.bottom) continue;
      if (labels.some((l) => Math.abs(l.top - top) < 20 && l.left < left + width && left < l.left + l.width)) continue;
      labels.push({ left, top, width, text, color: pressure ? SERIES[0].color : SERIES[1].color });
      break;
    }
  }

  const path = (points: TracePoint[], key: SeriesKey) => {
    let d = "", connected = false, previous = -Infinity;
    for (const p of points) {
      const value = p[key];
      if (!finite(p.t) || p.t < 0 || !finite(value) || p.t <= previous) {
        connected = false;
        continue;
      }
      d += `${connected ? "L" : "M"}${x(p.t).toFixed(1)},${y(value).toFixed(1)}`;
      connected = true;
      previous = p.t;
    }
    return d;
  };
  const steps = trace.filter((p, i) => {
    const prev = i > 0 ? trace[i - 1] : undefined;
    return prev != null && finite(p.t) && p.profileFrame != null &&
      prev.profileFrame != null && p.profileFrame !== prev.profileFrame;
  });

  return (
    <div className="chartwrap">
      <div ref={ref} className="chart__box">
        {plotW > 0 && plotH > 0 && (
          <svg className="chart__svg" width={width} height={height} role="img" aria-label={label} aria-describedby={descriptionId}>
            <desc id={descriptionId}>Elapsed time in seconds. Pressure in bar, flow in milliliters per second, weight flow in grams per second. {live ?
              "Solid lines are measured. Dashed colored lines are pump targets. Faded solid lines, when enabled, are the previous matching completed shot." :
              planned.length ? "Dashed lines show planned pressure or flow; exits can shorten steps. Planned smooth transitions show only goal markers, not predicted ramps." :
              "Solid lines are measured. Dashed colored lines are pump targets."}</desc>
            <defs><clipPath id={clipId}><rect x={PAD.left} y={PAD.top - 3} width={plotW + 6} height={plotH + 6} /></clipPath></defs>
            {Array.from({ length: Math.floor((max - min) / yStep) + 1 }, (_, i) => min + i * yStep).map((v, _i, ticks) => v === ticks[ticks.length - 1] && v !== max && max - v < yStep ? max : v).map((v) => (
              <g key={v}>
                <line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} stroke="hsl(var(--border-default))" strokeWidth={1} />
                <text className="chart__tick" x={PAD.left - 5} y={y(v) + 3.5} textAnchor="end">{v}</text>
              </g>
            ))}
            {Array.from({ length: Math.floor(span / xStep + 1e-9) + 1 }, (_, i) => i * xStep).map((t) => (
              <text key={t} className="chart__tick" x={x(t)} y={height - 4} textAnchor={x(t) > width - 34 ? "end" : "middle"}>{Number(t.toFixed(2))}s</text>
            ))}
            <g clipPath={`url(#${clipId})`}>
              {steps.map((p, i) => (
                <line key={i} x1={x(p.t)} x2={x(p.t)} y1={PAD.top} y2={PAD.top + plotH} stroke="hsl(var(--border-strong))" strokeDasharray="2 4">
                  <title>{profile?.steps[p.profileFrame!]?.name || `Profile step ${p.profileFrame! + 1}`}</title>
                </line>
              ))}
              {planned.map((goal, i) => (
                <g key={i} data-planned-target={goal.channel}>
                  <title>{goal.name}: {goal.value} {goal.channel === "pressure" ? "bar" : "mL/s"}{goal.smooth ? ". Smooth goal only; ramp depends on entry conditions." : ". Planned maximum duration; actual phase can end earlier."}</title>
                  {!goal.smooth && <line x1={x(goal.t0)} x2={x(goal.t1)} y1={y(goal.value)} y2={y(goal.value)} stroke={`hsl(var(--chart-${goal.channel}))`} strokeWidth={2.5} strokeDasharray="8 5" />}
                  <circle cx={x(goal.t1)} cy={y(goal.value)} r={4} fill="hsl(var(--surface-page))" stroke={`hsl(var(--chart-${goal.channel}))`} strokeWidth={2} />
                  {!goal.smooth && x(goal.t1) - x(goal.t0) >= 88 && (
                    <text className="chart__goal" x={x(goal.t0) + 4} y={y(goal.value) + (y(goal.value) < 28 ? 21 : -10)}
                      fill={`hsl(var(--chart-${goal.channel}))`}>
                      {x(goal.t1) - x(goal.t0) >= 54 + goal.name.length * 8 + (goal.channel === "flow" ? 14 : 0) + (String(goal.value).length - 1) * 10 && (
                        <>
                          <tspan className="chart__phase">{goal.name}</tspan>
                          <tspan className="chart__sep"> • </tspan>
                        </>
                      )}
                      {goal.value} {goal.channel === "pressure" ? "bar" : "mL/s"}
                    </text>
                  )}
                </g>
              ))}
              {SERIES.map((s) => (
                <path key={`ghost-${s.key}`} data-ghost={s.key} d={path(ghost, s.key)} fill="none" stroke={s.color} strokeOpacity={0.45} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              ))}
              {SERIES.map((s) => s.target && (
                <path key={s.target} data-target={s.key} d={path(targets, s.target)} fill="none" stroke={s.color} strokeOpacity={0.8} strokeWidth={1.5} strokeDasharray="6 4" strokeLinejoin="round" strokeLinecap="round" />
              ))}
              {SERIES.map((s) => (
                <path key={s.key} data-measured={s.key} d={path(trace, s.key)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              ))}
              {labels.map(({ left, top, text, color }) => (
                <text key={`${left}-${top}`} x={left} y={top} className="chart__goal" fill={color}
                  paintOrder="stroke" stroke="hsl(var(--surface-page))" strokeWidth={4} strokeLinejoin="round">{text}</text>
              ))}
            </g>
          </svg>
        )}
        {(controls || showLegend) && <div className="chart__overlay">
          {controls}
          {showLegend && <div className="chart__legend" aria-hidden="true" title="Solid: measured · Dashed: pump target · Faded: previous matching shot">
            <span><i className="chart__sample" />Actual</span>
            <span><i className="chart__sample chart__sample--target" />Target</span>
            {ghost.length > 0 && <span><i className="chart__sample chart__sample--ghost" />Ghost</span>}
          </div>}
        </div>}
      </div>
    </div>
  );
});
