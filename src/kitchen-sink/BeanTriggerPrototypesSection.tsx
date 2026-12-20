import { useRef, useState } from "react";
import { IconChevronDown, IconChevronRight, IconCoffee, IconPlus, IconSwitchHorizontal } from "@tabler/icons-react";
import "./BeanTriggerPrototypes.css";

const options = ["Option A", "Option B", "Option C"] as const;
type Option = (typeof options)[number];
const directions = {
  "Option A": "Inline dropdown",
  "Option B": "Coffee tile",
  "Option C": "Switch button",
};
const states = ["Normal", "Long name", "Empty"] as const;
type BeanState = (typeof states)[number];
const beans = {
  Normal: { name: "Neon Sorbet", meta: "September · 15d off roast" },
  "Long name": {
    name: "Finca El Paraíso Pink Bourbon — Double Anaerobic Thermal Shock",
    meta: "Sey · 21d off roast",
  },
  Empty: { name: "Select coffee", meta: "" },
};

function BeanTrigger({ option, state, onSelect }: {
  option: Option;
  state: BeanState;
  onSelect: (state: BeanState) => void;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const { name, meta } = beans[state];
  const ActionIcon = meta ? IconSwitchHorizontal : IconPlus;

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div
      className="bt-slot"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (open && event.key === "Escape") close();
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="bt-trigger"
        aria-expanded={open}
        title={meta ? `${name} · ${meta}` : name}
        onClick={() => setOpen(!open)}
      >
        {option === "Option B" && <IconCoffee size={26} aria-hidden />}
        <span className="bt-copy">
          <span className="bt-title">
            <span>{name}</span>
            {option === "Option A" && <IconChevronDown size={22} aria-hidden />}
          </span>
          {meta && <span className="bt-meta">{meta}</span>}
        </span>
        {option === "Option B" && <IconChevronRight size={20} aria-hidden />}
        {option === "Option C" && (
          <span className="bt-action">
            <ActionIcon size={20} aria-hidden />
            {meta && "Switch"}
          </span>
        )}
      </button>
      {open && (
        <div className="bt-list" role="group" aria-label="Sample coffees">
          {(["Normal", "Long name"] as const).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={state === key}
              onClick={() => { onSelect(key); close(); }}
            >
              {beans[key].name}
              <span className="bt-meta">{beans[key].meta}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function BeanTriggerPrototypesSection() {
  const [selected, select] = useState<Option | "Compare all">("Compare all");
  const [state, setState] = useState<BeanState>("Normal");

  return (
    <section className="ks__sec bt" id="bean-trigger-prototypes">
      <div className="ks__sec-head">
        <h2>Coffee selector</h2>
        <span className="ks__meta">Brew deck</span>
      </div>
      <div className="bt-controls">
        <div role="group" aria-label="Selector design">
          {([...options, "Compare all"] as const).map((key) => (
            <button key={key} type="button" aria-pressed={selected === key} onClick={() => select(key)}>
              {key}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Coffee state">
          {states.map((key) => (
            <button key={key} type="button" aria-pressed={state === key} onClick={() => setState(key)}>
              {key}
            </button>
          ))}
        </div>
      </div>
      {options.filter((key) => selected === "Compare all" || selected === key).map((option) => (
        <article key={option} data-option={option} aria-label={option}>
          <h3>{option} · {directions[option]}</h3>
          <div className="bt-deck">
            <BeanTrigger option={option} state={state} onSelect={setState} />
            <div className="bt-modes" aria-hidden>
              <span>Espresso</span><span>Steam</span><span>Water</span><span>Flush</span>
            </div>
            <div className="bt-favorites" aria-hidden>
              <span>Default</span><span>Blooming</span><span>Turbo</span>
            </div>
          </div>
        </article>
      ))}
    </section>
  );
}
