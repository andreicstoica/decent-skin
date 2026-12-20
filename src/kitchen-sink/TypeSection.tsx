import { useEffect, useLayoutEffect, useRef, useState } from "react";

const TYPE_ROWS = [
  {
    token: "--text-readout",
    label: "text-readout",
    sample: "29.4s",
    className: "num",
    weight: 600,
    lineHeight: 1,
  },
  {
    token: "--text-readout-sm",
    label: "text-readout-sm",
    sample: "8.9 bar · 2.1 mL/s",
    className: "num",
    weight: 500,
    lineHeight: 1.1,
  },
  {
    token: "--text-lg",
    label: "text-lg (wrapped heading)",
    sample: "Washed Pink Bourbon from Huila, Colombia — Blooming Espresso",
    className: "ks__type-wrap",
    weight: 600,
    lineHeight: 1.25,
  },
  {
    token: "--text-md",
    label: "text-md (iOS 16px input floor)",
    sample: "18.0 g dose · EK43 setting 2.4",
    className: "",
    weight: 500,
    lineHeight: 1.3,
  },
  {
    token: "--text-body",
    label: "text-body (wrapped paragraph)",
    sample:
      "Preinfusion holds 2.0 bar until first drops hit the cup, then declines steadily from 8.5 bar to 5.0 bar as the puck erodes.",
    className: "ks__type-wrap",
    weight: 400,
    lineHeight: 1.45,
  },
  {
    token: "--text-ui",
    label: "text-ui (controls)",
    sample: "Save changes · Mark cleaned · View all",
    className: "",
    weight: 500,
    lineHeight: 1.3,
  },
  {
    token: "--text-sm",
    label: "text-sm (metadata)",
    sample: "Sey Coffee · Roasted 14 days ago · 250g bag",
    className: "",
    weight: 400,
    lineHeight: 1.35,
  },
  {
    token: "--text-xs",
    label: "text-xs (labels & badges)",
    sample: "PRESSURE · FLOW · WEIGHT · IN USE",
    className: "lbl",
    weight: 500,
    lineHeight: 1.1,
  },
] as const;

function TypeSampleRow({
  token,
  label,
  sample,
  className,
  weight,
  lineHeight,
  themeKey,
}: (typeof TYPE_ROWS)[number] & { themeKey: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [measured, setMeasured] = useState("");

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const cs = getComputedStyle(el);
    const family = cs.fontFamily.split(",")[0]?.replace(/["']/g, "") ?? cs.fontFamily;
    setMeasured(`${family} · ${cs.fontSize} / ${cs.lineHeight} · w${cs.fontWeight}`);
  }, [themeKey]);

  return (
    <div className="ks__type-row">
      <p
        ref={ref}
        className={className}
        style={{
          margin: 0,
          fontSize: `var(${token})`,
          fontWeight: weight,
          lineHeight,
        }}
      >
        {sample}
      </p>
      <div className="ks__type-meta num">
        <div>{label}</div>
        <div>{measured}</div>
      </div>
    </div>
  );
}

export function TypeSection({ themeKey }: { themeKey: string }) {
  const [loadedFonts, setLoadedFonts] = useState<string[]>([]);

  useEffect(() => {
    if (typeof document === "undefined" || !("fonts" in document)) return;
    const collect = () => {
      const names = new Set<string>();
      document.fonts.forEach((f) => {
        if (f.status === "loaded") names.add(f.family.replace(/["']/g, ""));
      });
      setLoadedFonts([...names]);
    };
    collect();
    void document.fonts.ready.then(collect);
  }, []);

  return (
    <section id="type" className="ks__sec">
      <div className="ks__sec-head">
        <h2>2. Type</h2>
        <p className="ks__sub">
          Loaded fonts:{" "}
          {loadedFonts.length > 0 ? loadedFonts.join(", ") : "checking document.fonts…"}
        </p>
      </div>

      <div className="ks__stack">
        {TYPE_ROWS.map((row) => (
          <TypeSampleRow key={row.token} {...row} themeKey={themeKey} />
        ))}
      </div>

      <div className="ks__grid">
        <div className="ks__cell">
          <div className="ks__cell-label">Title face (Allo via shared .detail__h selector)</div>
          <h3 className="detail__h" style={{ margin: 0 }}>
            La Cabra — Kenya Nyeri Washed
          </h3>
        </div>
        <div className="ks__cell">
          <div className="ks__cell-label">Tabular digits (.num column)</div>
          <div className="ks__num-col num">
            <span>18.0 g → 36.2 g (1:2.0)</span>
            <span>11.1 g → 44.8 g (1:4.0)</span>
            <span>20.5 g → 41.0 g (1:2.0)</span>
          </div>
        </div>
      </div>
    </section>
  );
}
