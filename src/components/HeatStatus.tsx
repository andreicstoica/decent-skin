import { useState } from "react";
import { steamReady, type SteamHeat } from "../api/steamHeat";
import { useWorkflow } from "../api/useWorkflow";
import { StateDots } from "./StateDots";

function HeatLabel({ label }: { label: string }) {
  const [frame, setFrame] = useState({ current: label, previous: "" });
  if (label !== frame.current) setFrame({ current: label, previous: frame.current });
  const prefix = label.startsWith("Ready in ") && frame.previous.startsWith("Ready in ") ? "Ready in " : "";
  return (
    <span className="num">
      {prefix}<span className="heat-label__slot" key={label}>
        {frame.previous && <span aria-hidden="true" className="heat-label__out" data-previous={frame.previous.slice(prefix.length)} />}
        <span className={frame.previous ? "heat-label__in" : undefined}>{label.slice(prefix.length)}</span>
      </span>
    </span>
  );
}

function HeatRow({ name, heat, temperature, target, countdown }: {
  name: string;
  heat: "off" | "heating" | "ready";
  temperature: number | null;
  target: number;
  countdown?: string | null;
}) {
  if (heat === "heating") {
    return (
      <div className="heat__row heat__row--heating">
        <span className="heat__name">{name}</span>
        <StateDots temperature={temperature} target={target} />
        <span className="heat__value">
          {countdown ? <HeatLabel label={countdown} /> : (
            <><span className="sr-only">Heating, </span><span className="num">{temperature ?? "—"} / {target}°C</span></>
          )}
        </span>
      </div>
    );
  }
  return (
    <div className={`heat__row status--${heat}`}>
      <span className="heat__name">{name}</span>
      <span className="status__dot" aria-hidden />
      <span>{heat === "ready" ? "Ready" : "Off"}</span>
      {heat === "ready" && temperature !== null && <span className="num heat__value">{temperature}°C</span>}
    </div>
  );
}

/** The group head and the steam heater warm up separately, so each has its own row. */
export function HeatStatus({ groupReady, countdown, temperature, target, steam }: {
  groupReady: boolean;
  /** "Ready in 0:30", when the plugin has an estimate. */
  countdown: string | null;
  temperature: number | null;
  target: number;
  steam: number | null;
}) {
  const { data: workflow } = useWorkflow();
  const steamTarget = workflow?.steamSettings?.targetTemperature;
  const [held, setHeld] = useState<SteamHeat | null>(null);
  const known = steam !== null && steamTarget !== undefined;
  const ready = known && steamTarget > 0 && steamReady(held, steam, steamTarget);
  if (known && (held?.target !== steamTarget || held.ready !== ready)) setHeld({ target: steamTarget, ready });

  return (
    <div className="heat">
      <HeatRow name="Group" heat={groupReady ? "ready" : "heating"} temperature={temperature} target={target} countdown={countdown} />
      {known && (
        <HeatRow name="Steam" heat={steamTarget <= 0 ? "off" : ready ? "ready" : "heating"} temperature={steam} target={steamTarget} />
      )}
    </div>
  );
}
