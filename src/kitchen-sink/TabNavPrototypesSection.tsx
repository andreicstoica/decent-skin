import { useState } from "react";
import { MoonIcon } from "../components/ui/icons";
import "./TabNavPrototypes.css";

const options = ["Option A", "Option B", "Option C"] as const;
type Option = (typeof options)[number];
const designs = {
  "Option A": { title: "Underlined pages · inset modes", pages: "line", modes: "track" },
  "Option B": { title: "Quiet pages · instrument rail", pages: "quiet", modes: "rail" },
  "Option C": { title: "Inset pages · underlined modes", pages: "track", modes: "line" },
};
const pages = ["Brew", "Shots", "Beans", "Profiles", "Settings"];
const modes = ["Espresso", "Steam", "Water", "Flush"];

function NavigationSample({ option, hidden }: { option: Option; hidden: boolean }) {
  const design = designs[option];
  const [page, setPage] = useState("Brew");
  const [mode, setMode] = useState("Espresso");
  const [running, setRunning] = useState(false);
  const [sleeping, setSleeping] = useState(false);

  return (
    <article hidden={hidden} aria-label={option}>
      <div className="tn-caption">
        <h3>{option} · {design.title}</h3>
        {option === "Option B" && (
          <button
            type="button"
            className="tn-running"
            aria-pressed={running}
            onClick={() => {
              setSleeping(false);
              setPage("Brew");
              setMode("Steam");
              setRunning(!running);
            }}
          >
            Running
          </button>
        )}
      </div>
      <div className="tn-panel">
        <div className="tn-top">
          <div className="tn-status" data-sleeping={sleeping} aria-live="polite">
            {sleeping ? "Asleep" : <>{running ? "Steaming" : "Ready"}<span>92°C</span></>}
          </div>
          <div role="group" aria-label="Page" className={`tn-pages tn-${design.pages}`}>
            {pages.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={page === name}
                onClick={() => setPage(name)}
              >
                {name}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="tn-sleep"
            aria-label="Sleep"
            aria-pressed={sleeping}
            onClick={() => {
              setRunning(false);
              setSleeping(!sleeping);
            }}
          >
            <MoonIcon />
          </button>
        </div>
        <div className="tn-deck">
          <strong>Neon Sorbet</strong>
          <div
            role="group"
            aria-label="Brew mode"
            className={`tn-modes tn-${design.modes}`}
            data-running={running}
          >
            {modes.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={mode === name}
                onClick={() => {
                  setPage("Brew");
                  setMode(name);
                  if (name !== "Steam") setRunning(false);
                }}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      </div>
    </article>
  );
}

export function TabNavPrototypesSection() {
  const [selected, select] = useState<Option | "Compare all">("Compare all");

  return (
    <section className="ks__sec tn" id="tab-nav-prototypes">
      <div className="ks__sec-head">
        <h2>Tab navigation</h2>
        <span className="ks__meta">Topbar and Brew deck</span>
      </div>
      <div className="tn-picker tn-track" role="group" aria-label="Navigation design">
        {([...options, "Compare all"] as const).map((key) => (
          <button key={key} type="button" aria-pressed={selected === key} onClick={() => select(key)}>
            {key}
          </button>
        ))}
      </div>
      {options.map((option) => (
        <NavigationSample key={option} option={option} hidden={selected !== "Compare all" && selected !== option} />
      ))}
    </section>
  );
}
