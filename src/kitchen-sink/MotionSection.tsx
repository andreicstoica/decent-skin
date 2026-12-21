import { useState } from "react";

const MOTIONS = [
  {
    id: "press",
    label: "Press feedback",
    detail: "duration-press (80ms) · ease-out",
    duration: "var(--duration-press)",
    easing: "var(--ease-out)",
  },
  {
    id: "ui",
    label: "Control state",
    detail: "duration-ui (160ms) · ease-out",
    duration: "var(--duration-ui)",
    easing: "var(--ease-out)",
  },
  {
    id: "overlay",
    label: "Overlay entrance",
    detail: "duration-overlay (180ms) · ease-out",
    duration: "var(--duration-overlay)",
    easing: "var(--ease-out)",
  },
  {
    id: "move",
    label: "Spatial move",
    detail: "duration-ui (160ms) · ease-in-out",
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
        <h2>Motion</h2>
        <span className="ks__meta">Press a tile to play once</span>
      </div>

      <div className="ks__motion-list">
        {MOTIONS.map((m) => {
          const active = !!toggled[m.id];
          return (
            <button
              key={m.id}
              type="button"
              className="ks__motion-btn"
              onClick={() => play(m.id)}
            >
              <span className="row__title">{m.label}</span>
              <span className="ks__meta num">{m.detail}</span>
              <div className="ks__motion-track" aria-hidden="true">
                <div
                  className="ks__motion-dot"
                  style={{
                    transform: active ? "translateX(180px)" : "translateX(0)",
                    transition: `transform ${m.duration} ${m.easing}`,
                  }}
                />
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
