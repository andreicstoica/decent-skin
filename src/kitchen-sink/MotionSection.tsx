import { useState } from "react";

const MOTIONS = [
  {
    id: "press",
    label: "Press feedback",
    detail: "duration-press (80ms) · ease-out — buttons, steppers, presets",
    duration: "var(--duration-press)",
    easing: "var(--ease-out)",
  },
  {
    id: "ui",
    label: "Control state",
    detail: "duration-ui (160ms) · ease-out — tabs, borders, color shifts",
    duration: "var(--duration-ui)",
    easing: "var(--ease-out)",
  },
  {
    id: "overlay",
    label: "Overlay entrance",
    detail: "duration-overlay (180ms) · ease-out — cleaning wizard, dialogs",
    duration: "var(--duration-overlay)",
    easing: "var(--ease-out)",
  },
  {
    id: "move",
    label: "Spatial move",
    detail: "duration-ui (160ms) · ease-in-out — moving indicators",
    duration: "var(--duration-ui)",
    easing: "var(--ease-in-out)",
  },
] as const;

export function MotionSection() {
  const [toggled, setToggled] = useState<Record<string, boolean>>({});

  const play = (id: string) => {
    setToggled((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <section id="motion" className="ks__sec">
      <div className="ks__sec-head">
        <h2>4. Motion</h2>
        <p className="ks__sub">Press any tile to play its duration and easing pair once (no looping).</p>
      </div>

      <div className="ks__grid">
        {MOTIONS.map((m) => {
          const active = !!toggled[m.id];
          return (
            <div key={m.id} className="ks__cell">
              <button
                type="button"
                className="ks__motion-btn"
                onClick={() => play(m.id)}
              >
                <span className="row__title">{m.label}</span>
                <span className="row__sub">{m.detail}</span>
                <div className="ks__motion-track" aria-hidden="true">
                  <div
                    className="ks__motion-dot"
                    style={{
                      transform: active ? "translateX(160px)" : "translateX(0)",
                      transition: `transform ${m.duration} ${m.easing}`,
                    }}
                  />
                </div>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
