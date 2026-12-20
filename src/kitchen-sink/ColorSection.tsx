import { useLayoutEffect, useRef, useState } from "react";
import { measureContrast, parseCssRgb, rgbToHex } from "./measure";

const SURFACES = [
  { token: "--surface-page", label: "page" },
  { token: "--surface-panel", label: "panel" },
  { token: "--surface-sunken", label: "sunken" },
  { token: "--surface-control", label: "control" },
  { token: "--surface-selected", label: "selected" },
] as const;

const TEXT_ROLES = [
  { token: "--content-primary", label: "content-primary", sample: "18.0g → 36.2g" },
  { token: "--content-secondary", label: "content-secondary", sample: "93.0°C · 29s" },
  { token: "--accent-text", label: "accent-text", sample: "In use" },
  { token: "--status-danger", label: "status-danger", sample: "Water low" },
] as const;

const FILL_PAIRS = [
  { bg: "--accent-fill", fg: "--content-on-accent", label: "accent-fill", sample: "Load profile" },
  { bg: "--accent-hover", fg: "--content-on-accent", label: "accent-hover", sample: "Load profile (hover)" },
  { bg: "--status-danger", fg: "--content-on-accent", label: "status-danger", sample: "Stop espresso" },
  { bg: "--status-warn", fg: "--content-primary", label: "status-warn (meter)", sample: "Tank low" },
  { bg: "--status-ok", fg: "--content-on-accent", label: "status-ok (dot)", sample: "Ready" },
] as const;

const CHART_ROLES = [
  { token: "--chart-pressure", label: "chart-pressure", value: "8.9 bar" },
  { token: "--chart-flow", label: "chart-flow", value: "2.1 mL/s" },
  { token: "--chart-weight", label: "chart-weight", value: "36.2 g" },
] as const;

const PRIMITIVE_SCALES: Array<{
  name: string;
  steps: Array<{ step: string; hsl: string }>;
}> = [
  {
    name: "neutral",
    steps: [
      { step: "0", hsl: "0 0% 100%" },
      { step: "50", hsl: "0 0% 96%" },
      { step: "200", hsl: "0 0% 85%" },
      { step: "300", hsl: "0 0% 77%" },
      { step: "600", hsl: "0 0% 40%" },
      { step: "900", hsl: "0 0% 15%" },
    ],
  },
  {
    name: "slate",
    steps: [
      { step: "50", hsl: "220 10% 95%" },
      { step: "300", hsl: "220 6% 70%" },
      { step: "700", hsl: "225 6% 28%" },
      { step: "750", hsl: "225 6% 19%" },
      { step: "800", hsl: "225 7% 17%" },
      { step: "850", hsl: "225 8% 14%" },
      { step: "900", hsl: "225 9% 10%" },
      { step: "925", hsl: "225 9% 8%" },
      { step: "950", hsl: "225 10% 6%" },
    ],
  },
  {
    name: "cobalt",
    steps: [
      { step: "400", hsl: "234 100% 74%" },
      { step: "450", hsl: "235 100% 67%" },
      { step: "500", hsl: "235 100% 61%" },
      { step: "600", hsl: "235 66% 48%" },
    ],
  },
  {
    name: "status",
    steps: [
      { step: "vermilion.400", hsl: "9 76% 62%" },
      { step: "vermilion.600", hsl: "9 69% 45%" },
      { step: "amber.400", hsl: "47 95% 58%" },
      { step: "amber.500", hsl: "47 98% 50%" },
      { step: "emerald.400", hsl: "146 72% 48%" },
      { step: "emerald.600", hsl: "146 100% 33%" },
    ],
  },
];

function MatrixCell({
  surfaceToken,
  textToken,
  sample,
  themeKey,
}: {
  surfaceToken: string;
  textToken: string;
  sample: string;
  themeKey: string;
}) {
  const cellRef = useRef<HTMLTableCellElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [ratio, setRatio] = useState<number | null>(null);

  useLayoutEffect(() => {
    if (!cellRef.current || !textRef.current) return;
    setRatio(measureContrast(textRef.current, cellRef.current).ratio);
  }, [themeKey]);

  const fail = ratio !== null && ratio < 4.5;
  return (
    <td ref={cellRef} style={{ backgroundColor: `hsl(var(${surfaceToken}))` }}>
      <div className="ks__matrix-cell">
        <span
          ref={textRef}
          className="ks__matrix-sample num"
          style={{ color: `hsl(var(${textToken}))` }}
        >
          {sample}
        </span>
        <span className={`ks__ratio num ${fail ? "ks__ratio--fail" : ""}`}>
          {ratio !== null ? `${ratio.toFixed(2)}:1` : "—"}
          {fail ? " (< 4.5)" : ""}
        </span>
      </div>
    </td>
  );
}

function SurfaceHeader({ token, label, themeKey }: { token: string; label: string; themeKey: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [hex, setHex] = useState("");

  useLayoutEffect(() => {
    if (!ref.current) return;
    const rgb = parseCssRgb(getComputedStyle(ref.current).backgroundColor);
    setHex(rgb ? rgbToHex(rgb) : "");
  }, [themeKey]);

  return (
    <th>
      <span
        ref={ref}
        style={{ backgroundColor: `hsl(var(${token}))`, display: "none" }}
        aria-hidden="true"
      />
      <div>{label}</div>
      <div className="num">{hex}</div>
    </th>
  );
}

function FillPairRow({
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
  const [info, setInfo] = useState<{ ratio: number | null; bgHex: string }>({ ratio: null, bgHex: "" });

  useLayoutEffect(() => {
    if (!boxRef.current || !textRef.current) return;
    const m = measureContrast(textRef.current, boxRef.current);
    setInfo({ ratio: m.ratio, bgHex: m.bgHex });
  }, [themeKey]);

  const fail = info.ratio !== null && info.ratio < 4.5;
  return (
    <div
      ref={boxRef}
      className="ks__fill-row"
      style={{ backgroundColor: `hsl(var(${bg}))`, color: `hsl(var(${fg}))` }}
    >
      <span ref={textRef} style={{ fontWeight: 500 }}>
        {sample}
      </span>
      <span className="ks__ratio num">
        {label} · {info.bgHex} · {info.ratio !== null ? `${info.ratio.toFixed(2)}:1` : "—"}
        {fail ? " (< 4.5)" : ""}
      </span>
    </div>
  );
}

export function ColorSection({ themeKey }: { themeKey: string }) {
  return (
    <section id="color" className="ks__sec">
      <div className="ks__sec-head">
        <h2>Color</h2>
        <span className="ks__meta">Measured live from computed styles · AA floor 4.5:1</span>
      </div>

      <div className="ks__matrix-wrap">
        <table className="ks__matrix">
          <thead>
            <tr>
              <th className="ks__matrix-role">Role / Surface</th>
              {SURFACES.map((s) => (
                <SurfaceHeader key={s.token} token={s.token} label={s.label} themeKey={themeKey} />
              ))}
            </tr>
          </thead>
          <tbody>
            {TEXT_ROLES.map((role) => (
              <tr key={role.token}>
                <th className="ks__matrix-role" scope="row">
                  <span className="lbl">{role.label}</span>
                </th>
                {SURFACES.map((s) => (
                  <MatrixCell
                    key={s.token}
                    surfaceToken={s.token}
                    textToken={role.token}
                    sample={role.sample}
                    themeKey={themeKey}
                  />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="ks__split">
        <div className="ks__stack">
          <span className="lbl">Nested surfaces</span>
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

          <span className="lbl">Borders by surface</span>
          <div className="ks__border-row">
            {SURFACES.slice(0, 3).map((s) => (
              <div
                key={s.token}
                className="ks__border-card"
                style={{ backgroundColor: `hsl(var(${s.token}))` }}
              >
                <span className="lbl">{s.label}</span>
                <div
                  className="ks__border-chip"
                  style={{ border: "1px solid hsl(var(--border-default))" }}
                >
                  border-default
                </div>
                <div
                  className="ks__border-chip"
                  style={{ border: "1px solid hsl(var(--border-strong))" }}
                >
                  border-strong
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="ks__stack">
          <span className="lbl">Accent &amp; status fills</span>
          {FILL_PAIRS.map((p) => (
            <FillPairRow key={p.label} {...p} themeKey={themeKey} />
          ))}

          <span className="lbl">Chart channels</span>
          <div className="ks__row">
            {CHART_ROLES.map((c) => (
              <div key={c.token} className="ks__stack" style={{ gap: "var(--space-1)" }}>
                <span className="num" style={{ color: `hsl(var(${c.token}))`, fontWeight: 600 }}>
                  {c.value}
                </span>
                <span className="ks__meta">{c.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="ks__scales">
        <span className="lbl">Primitives</span>
        {PRIMITIVE_SCALES.map((scale) => (
          <div key={scale.name} className="ks__scale-row">
            <span className="ks__meta">{scale.name}</span>
            <div className="ks__strip">
              {scale.steps.map((s) => (
                <div key={s.step} className="ks__swatch">
                  <div className="ks__swatch-chip" style={{ backgroundColor: `hsl(${s.hsl})` }} />
                  <span className="ks__meta num">{s.step}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
