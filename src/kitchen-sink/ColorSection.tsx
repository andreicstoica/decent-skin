import { useLayoutEffect, useRef, useState } from "react";
import { measureContrast, parseCssRgb, rgbToHex } from "./measure";

const SURFACES = [
  { token: "--surface-page", label: "surface-page", job: "Main page, modal body" },
  { token: "--surface-panel", label: "surface-panel", job: "Tablet deck, top bar" },
  { token: "--surface-sunken", label: "surface-sunken", job: "Inputs, tracks, disabled buttons" },
  { token: "--surface-control", label: "surface-control", job: "Brew deck controls, quiet tags" },
  { token: "--surface-selected", label: "surface-selected", job: "Neutral selected tab or segment" },
] as const;

const TEXT_ROLES = [
  { token: "--content-primary", label: "content-primary", sample: "Ethiopian Guji Natural — 18.0g in, 36.2g out" },
  { token: "--content-secondary", label: "content-secondary", sample: "Roasted 12 days ago · 93.0°C · 29s" },
  { token: "--accent-text", label: "accent-text", sample: "In use · View all profiles" },
  { token: "--status-danger", label: "status-danger", sample: "Water tank low — refill before next pull" },
] as const;

const FILL_PAIRS = [
  { bg: "--accent-fill", fg: "--content-on-accent", label: "accent-fill / content-on-accent", sample: "Load profile" },
  { bg: "--accent-hover", fg: "--content-on-accent", label: "accent-hover / content-on-accent", sample: "Load profile (hover)" },
  { bg: "--status-danger", fg: "--content-on-accent", label: "status-danger / content-on-accent", sample: "Stop espresso" },
  { bg: "--status-warn", fg: "--content-primary", label: "status-warn (meter fill)", sample: "Water low indicator" },
  { bg: "--status-ok", fg: "--content-on-accent", label: "status-ok (status dot)", sample: "Machine ready" },
] as const;

const CHART_ROLES = [
  { token: "--chart-pressure", label: "chart-pressure", unit: "8.9 bar" },
  { token: "--chart-flow", label: "chart-flow", unit: "2.1 mL/s" },
  { token: "--chart-weight", label: "chart-weight", unit: "36.2 g" },
] as const;

const PRIMITIVE_SCALES: Array<{
  name: string;
  steps: Array<{ step: string; hsl: string; used: boolean }>;
}> = [
  {
    name: "neutral",
    steps: [
      { step: "0", hsl: "0 0% 100%", used: true },
      { step: "50", hsl: "0 0% 96%", used: true },
      { step: "200", hsl: "0 0% 85%", used: true },
      { step: "300", hsl: "0 0% 77%", used: true },
      { step: "600", hsl: "0 0% 40%", used: true },
      { step: "900", hsl: "0 0% 15%", used: true },
    ],
  },
  {
    name: "slate",
    steps: [
      { step: "50", hsl: "220 10% 95%", used: true },
      { step: "300", hsl: "220 6% 70%", used: true },
      { step: "700", hsl: "225 6% 28%", used: true },
      { step: "750", hsl: "225 6% 19%", used: true },
      { step: "800", hsl: "225 7% 17%", used: true },
      { step: "850", hsl: "225 8% 14%", used: true },
      { step: "900", hsl: "225 9% 10%", used: true },
      { step: "925", hsl: "225 9% 8%", used: true },
      { step: "950", hsl: "225 10% 6%", used: true },
    ],
  },
  {
    name: "cobalt",
    steps: [
      { step: "400", hsl: "234 100% 74%", used: true },
      { step: "450", hsl: "235 100% 67%", used: true },
      { step: "500", hsl: "235 100% 61%", used: true },
      { step: "600", hsl: "235 66% 48%", used: true },
    ],
  },
  {
    name: "vermilion / amber / emerald",
    steps: [
      { step: "vermilion.400", hsl: "9 76% 62%", used: true },
      { step: "vermilion.600", hsl: "9 69% 45%", used: true },
      { step: "amber.400", hsl: "47 95% 58%", used: true },
      { step: "amber.500", hsl: "47 98% 50%", used: true },
      { step: "emerald.400", hsl: "146 72% 48%", used: true },
      { step: "emerald.600", hsl: "146 100% 33%", used: true },
    ],
  },
];

function SurfaceContrastCard({
  token,
  label,
  job,
  themeKey,
}: {
  token: string;
  label: string;
  job: string;
  themeKey: string;
}) {
  const bgRef = useRef<HTMLDivElement>(null);
  const textRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const [bgHex, setBgHex] = useState("");
  const [ratios, setRatios] = useState<Array<{ ratio: number | null; fgHex: string }>>([]);

  useLayoutEffect(() => {
    const bgEl = bgRef.current;
    if (!bgEl) return;
    const bgRgb = parseCssRgb(getComputedStyle(bgEl).backgroundColor);
    setBgHex(bgRgb ? rgbToHex(bgRgb) : "");
    setRatios(
      TEXT_ROLES.map((_, i) => {
        const el = textRefs.current[i];
        if (!el) return { ratio: null, fgHex: "" };
        const m = measureContrast(el, bgEl);
        return { ratio: m.ratio, fgHex: m.fgHex };
      }),
    );
  }, [themeKey]);

  return (
    <div
      ref={bgRef}
      className="ks__surface-sample"
      style={{ backgroundColor: `hsl(var(${token}))` }}
    >
      <div className="ks__cell-label">
        <span>{label} — {job}</span>
        <span className="num">{bgHex}</span>
      </div>
      {TEXT_ROLES.map((role, i) => {
        const measured = ratios[i];
        const ratio = measured?.ratio ?? null;
        const fail = ratio !== null && ratio < 4.5;
        return (
          <div key={role.token} className="ks__contrast-line">
            <span
              ref={(el) => {
                textRefs.current[i] = el;
              }}
              style={{ color: `hsl(var(${role.token}))` }}
            >
              {role.sample}
            </span>
            <span className={`ks__ratio num ${fail ? "ks__ratio--fail" : ""}`}>
              {role.label} · {measured?.fgHex} · {ratio !== null ? `${ratio.toFixed(2)}:1` : "—"}
              {fail ? " (< 4.5)" : ""}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function FillPairChip({
  bg,
  fg,
  label,
  sample,
  themeKey,
}: {
  bg: string;
  fg: string;
  label: string;
  sample: string;
  themeKey: string;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [info, setInfo] = useState<{ ratio: number | null; fgHex: string; bgHex: string }>({
    ratio: null,
    fgHex: "",
    bgHex: "",
  });

  useLayoutEffect(() => {
    if (!boxRef.current || !textRef.current) return;
    setInfo(measureContrast(textRef.current, boxRef.current));
  }, [themeKey]);

  const fail = info.ratio !== null && info.ratio < 4.5;
  return (
    <div
      ref={boxRef}
      className="ks__surface-sample"
      style={{ backgroundColor: `hsl(var(${bg}))`, borderColor: "transparent" }}
    >
      <div className="ks__contrast-line">
        <span ref={textRef} style={{ color: `hsl(var(${fg}))`, fontWeight: 500 }}>
          {sample}
        </span>
        <span className="ks__ratio num" style={{ color: `hsl(var(${fg}))` }}>
          {info.bgHex} · {info.ratio !== null ? `${info.ratio.toFixed(2)}:1` : "—"}
          {fail ? " (< 4.5)" : ""}
        </span>
      </div>
      <span className="ks__ratio" style={{ color: `hsl(var(${fg}))`, opacity: 0.85 }}>
        {label}
      </span>
    </div>
  );
}

export function ColorSection({ themeKey }: { themeKey: string }) {
  return (
    <section id="color" className="ks__sec">
      <div className="ks__sec-head">
        <h2>1. Color, by job</h2>
        <p className="ks__sub">Measured from computed styles; ratios under 4.5:1 are marked.</p>
      </div>

      <div className="ks__stack">
        {SURFACES.map((s) => (
          <SurfaceContrastCard key={s.token} {...s} themeKey={themeKey} />
        ))}
      </div>

      <div className="ks__grid">
        <div className="ks__cell">
          <div className="ks__cell-label">Nested surfaces (page → panel → sunken → control → selected)</div>
          <div className="ks__nest" style={{ backgroundColor: "hsl(var(--surface-page))" }}>
            <span className="lbl">surface-page</span>
            <div className="ks__nest" style={{ backgroundColor: "hsl(var(--surface-panel))" }}>
              <span className="lbl">surface-panel</span>
              <div className="ks__nest" style={{ backgroundColor: "hsl(var(--surface-sunken))" }}>
                <span className="lbl">surface-sunken</span>
                <div className="ks__nest" style={{ backgroundColor: "hsl(var(--surface-control))" }}>
                  <span className="lbl">surface-control</span>
                  <div className="ks__nest" style={{ backgroundColor: "hsl(var(--surface-selected))" }}>
                    <span className="lbl">surface-selected</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="ks__cell">
          <div className="ks__cell-label">Borders on each surface</div>
          <div className="ks__stack">
            {SURFACES.slice(0, 3).map((s) => (
              <div
                key={s.token}
                className="ks__row"
                style={{
                  padding: "var(--space-4)",
                  borderRadius: "var(--radius-md)",
                  backgroundColor: `hsl(var(${s.token}))`,
                }}
              >
                <div
                  className="ks__border-box"
                  style={{ border: "1px solid hsl(var(--border-default))" }}
                >
                  border-default on {s.label}
                </div>
                <div
                  className="ks__border-box"
                  style={{ border: "1px solid hsl(var(--border-strong))" }}
                >
                  border-strong on {s.label}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="ks__grid">
        <div className="ks__cell">
          <div className="ks__cell-label">Accent &amp; status fills</div>
          <div className="ks__stack">
            {FILL_PAIRS.map((p) => (
              <FillPairChip key={p.label} {...p} themeKey={themeKey} />
            ))}
          </div>
        </div>

        <div className="ks__cell">
          <div className="ks__cell-label">Chart channels</div>
          <div className="ks__stack">
            {CHART_ROLES.map((c) => (
              <div key={c.token} className="ks__contrast-line">
                <span style={{ color: `hsl(var(${c.token}))`, fontWeight: 600 }} className="num">
                  {c.unit}
                </span>
                <span className="lbl">{c.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="ks__stack">
        <div className="ks__cell-label">Primitive scales (from DESIGN.md)</div>
        {PRIMITIVE_SCALES.map((scale) => (
          <div key={scale.name} className="ks__stack">
            <span className="lbl">{scale.name}</span>
            <div className="ks__strip">
              {scale.steps.map((s) => (
                <div key={s.step} className="ks__swatch">
                  <div className="ks__swatch-chip" style={{ backgroundColor: `hsl(${s.hsl})` }} />
                  <span className="ks__ratio num">
                    {s.step} {!s.used ? "(unused)" : ""}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
