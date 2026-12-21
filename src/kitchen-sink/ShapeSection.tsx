import { useLayoutEffect, useRef, useState } from "react";

const RADII = [
  { token: "--radius-xs", label: "radius-xs", job: "Badges, meters" },
  { token: "--radius-sm", label: "radius-sm", job: "Tags, inputs, segments" },
  { token: "--radius-md", label: "radius-md", job: "Buttons, presets, modes" },
  { token: "--radius-lg", label: "radius-lg", job: "Cards, dialogs" },
] as const;

function RadiusSample({ token, label, job }: (typeof RADII)[number]) {
  const ref = useRef<HTMLDivElement>(null);
  const [px, setPx] = useState("");

  useLayoutEffect(() => {
    if (!ref.current) return;
    setPx(getComputedStyle(ref.current).borderRadius);
  }, []);

  return (
    <div className="ks__stack" style={{ gap: "var(--space-2)" }}>
      <div
        ref={ref}
        className="ks__radius-box num"
        style={{ borderRadius: `var(${token})` }}
      >
        {px}
      </div>
      <span className="lbl">{label}</span>
      <span className="ks__meta">{job}</span>
    </div>
  );
}

export function ShapeSection() {
  return (
    <section id="shape" className="ks__sec">
      <div className="ks__sec-head">
        <h2>Shape &amp; Elevation</h2>
      </div>

      <div className="ks__split">
        <div className="ks__stack">
          <span className="lbl">Radii</span>
          <div className="ks__row">
            {RADII.map((r) => (
              <RadiusSample key={r.token} {...r} />
            ))}
          </div>

          <span className="lbl">Nested corners</span>
          <div className="ks__radius-nest-outer">
            <div className="ks__radius-nest-inner">
              radius-sm inside radius-lg (16px padding)
            </div>
          </div>
          <div>
            <div className="seg" role="group" aria-label="Nested segmented control">
              <button type="button" className="seg__b seg__b--on" aria-pressed="true">
                radius-sm in radius-md (2px pad)
              </button>
              <button type="button" className="seg__b" aria-pressed="false">
                Off
              </button>
            </div>
          </div>
        </div>

        <div className="ks__stack">
          <span className="lbl">Shadows &amp; dark edge</span>
          <div
            className="ks__shadow-tile"
            style={{
              backgroundColor: "hsl(var(--accent-fill))",
              color: "hsl(var(--content-on-accent))",
              boxShadow: "var(--shadow-active)",
            }}
          >
            <strong>shadow-active</strong>
            <span className="ks__ratio">Running .mode--on only</span>
          </div>
          <div
            className="ks__shadow-tile"
            style={{
              backgroundColor: "hsl(var(--surface-selected))",
              boxShadow: "var(--elevation-edge, none)",
              border: "var(--rule-w) solid hsl(var(--border-default))",
            }}
          >
            <strong>elevation-edge</strong>
            <span className="ks__meta">Dark-mode 1px inset hairline</span>
          </div>
        </div>
      </div>
    </section>
  );
}
