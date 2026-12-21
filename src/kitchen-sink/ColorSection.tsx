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

interface FillPair {
  bg: string;
  fg: string;
  label: string;
  sample: string;
  isEffect?: boolean;
  backdrop?: string;
}

const FILL_PAIRS: readonly FillPair[] = [
  { bg: "--accent-fill", fg: "--content-on-accent", label: "accent-fill", sample: "Load profile" },
  { bg: "--accent-hover", fg: "--content-on-accent", label: "accent-hover", sample: "Load profile (hover)" },
  {
    bg: "--accent-tint",
    fg: "--accent-text",
    label: "accent-tint",
    sample: "In use",
    isEffect: true,
    backdrop: "--surface-page",
  },
  { bg: "--status-danger-fill", fg: "--content-on-accent", label: "status-danger-fill", sample: "Stop espresso" },
];

const STATUS_INDICATORS = [
  { token: "--status-warn", label: "status-warn (meter / dot)", sample: "Tank low" },
  { token: "--status-ok", label: "status-ok (dot)", sample: "Ready" },
] as const;

const CHART_ROLES = [
  { token: "--chart-pressure", label: "chart-pressure", value: "8.9 bar" },
  { token: "--chart-flow", label: "chart-flow", value: "2.1 mL/s" },
  { token: "--chart-weight", label: "chart-weight", value: "36.2 g" },
] as const;

const PRIMITIVE_SCALES: Array<{
  name: string;
  steps: Array<{ step: string; token: string }>;
}> = [
  {
    name: "surfaces",
    steps: [
      { step: "page", token: "--surface-page" },
      { step: "panel", token: "--surface-panel" },
      { step: "sunken", token: "--surface-sunken" },
      { step: "control", token: "--surface-control" },
      { step: "selected", token: "--surface-selected" },
    ],
  },
  {
    name: "content & lines",
    steps: [
      { step: "primary", token: "--content-primary" },
      { step: "secondary", token: "--content-secondary" },
      { step: "border", token: "--border-default" },
      { step: "border-strong", token: "--border-strong" },
    ],
  },
  {
    name: "accent",
    steps: [
      { step: "fill", token: "--accent-fill" },
      { step: "hover", token: "--accent-hover" },
      { step: "text", token: "--accent-text" },
    ],
  },
  {
    name: "status",
    steps: [
      { step: "danger", token: "--status-danger" },
      { step: "danger-fill", token: "--status-danger-fill" },
      { step: "warn", token: "--status-warn" },
      { step: "ok", token: "--status-ok" },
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
  isEffect,
  backdrop,
  themeKey,
}: FillPair & { themeKey: string }) {
  const backdropRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [info, setInfo] = useState<{ ratio: number | null; bgHex: string }>({ ratio: null, bgHex: "" });

  useLayoutEffect(() => {
    if (!boxRef.current || !textRef.current) return;
    const m = measureContrast(textRef.current, boxRef.current, backdropRef.current ?? undefined);
    setInfo({ ratio: m.ratio, bgHex: m.bgHex });
  }, [themeKey]);

  const fail = info.ratio !== null && info.ratio < 4.5;
  const row = (
    <div
      ref={boxRef}
      className="ks__fill-row"
      style={{
        backgroundColor: isEffect ? `var(${bg})` : `hsl(var(${bg}))`,
        color: `hsl(var(${fg}))`,
      }}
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

  if (!backdrop) return row;

  return (
    <div
      ref={backdropRef}
      style={{
        backgroundColor: `hsl(var(${backdrop}))`,
        borderRadius: "var(--radius-md)",
      }}
    >
      {row}
    </div>
  );
}

function IndicatorRow({
  token,
  label,
  sample,
  themeKey,
}: {
  token: string;
  label: string;
  sample: string;
  themeKey: string;
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);
  const [info, setInfo] = useState<{ ratio: number | null; hex: string }>({ ratio: null, hex: "" });

  useLayoutEffect(() => {
    if (!rowRef.current || !dotRef.current) return;
    const m = measureContrast(dotRef.current, rowRef.current);
    setInfo({ ratio: m.ratio, hex: m.fgHex });
  }, [themeKey]);

  return (
    <div
      ref={rowRef}
      className="ks__fill-row"
      style={{
        backgroundColor: "hsl(var(--surface-panel))",
        color: "hsl(var(--content-primary))",
        border: "1px solid hsl(var(--border-default))",
      }}
    >
      <span style={{ display: "inline-flex", alignItems: "center", gap: "var(--space-4)", fontWeight: 500 }}>
        <span
          ref={dotRef}
          aria-hidden="true"
          style={{
            width: "10px",
            height: "10px",
            borderRadius: "50%",
            backgroundColor: `hsl(var(${token}))`,
            color: `hsl(var(${token}))`,
            flex: "none",
          }}
        />
        {sample}
      </span>
      <span className="ks__ratio num">
        {label} · {info.hex} · {info.ratio !== null ? `${info.ratio.toFixed(2)}:1` : "—"} (non-text)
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

          <span className="lbl">Status indicators</span>
          {STATUS_INDICATORS.map((item) => (
            <IndicatorRow key={item.token} {...item} themeKey={themeKey} />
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
        <span className="lbl">Active mode tokens</span>
        {PRIMITIVE_SCALES.map((scale) => (
          <div key={scale.name} className="ks__scale-row">
            <span className="ks__meta">{scale.name}</span>
            <div className="ks__strip">
              {scale.steps.map((s) => (
                <div key={s.step} className="ks__swatch">
                  <div className="ks__swatch-chip" style={{ backgroundColor: `hsl(var(${s.token}))` }} />
                  <span className="ks__meta">{s.step}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
