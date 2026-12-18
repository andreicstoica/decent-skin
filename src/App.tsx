import { useEffect, useMemo, useState } from "react";
import { StateDots } from "./components/StateDots";
import { restUrl } from "./api/gateway";
import { useHeartbeat } from "./api/usePresence";
import { heatUpLabel } from "./api/useTimeToReady";
import { TelemetryBridge, useTelemetrySelector } from "./api/telemetryStore";
import { useShotFinishedTracking } from "./api/useShotFinished";
import { waterInfo } from "./api/useWater";
import { useWorkflowEvents } from "./api/useWorkflowEvents";
import { useWorkflow } from "./api/useWorkflow";
import { useMinShotSeconds, useSettings } from "./api/useSettings";
import { useDecaidSettings } from "./api/useDecaidSettings";
import { useMaintenance } from "./api/useMaintenance";
import { BrewView } from "./views/BrewView";
import { ShotsView } from "./views/ShotsView";
import { BeansView } from "./views/BeansView";
import { SettingsView } from "./views/SettingsView";
import { ProfilesView } from "./views/ProfilesView";
import { RateShotView } from "./views/RateShotView";
import { SleepScreen } from "./components/SleepScreen";
import { MoonIcon } from "./components/icons";
import { EXTRACTING, isBrewMode, stateLabel, type MachineState } from "./api/types";

const TABS = ["Brew", "Shots", "Beans", "Profiles", "Settings"] as const;
type Tab = (typeof TABS)[number];

const RESTING: ReadonlySet<MachineState> = new Set(["sleeping", "schedIdle"]);

/**
 * Deep links such as `?tab=beans&add=1` come from the phone QR code. They are
 * read once on load, then dropped from the address so a reload starts clean.
 */
function readLaunch(): { tab: Tab; add: boolean } {
  const params = new URLSearchParams(window.location.search);
  const wanted = params.get("tab")?.toLowerCase();
  const tab = TABS.find((t) => t.toLowerCase() === wanted) ?? "Brew";
  return { tab, add: tab === "Beans" && params.get("add") === "1" };
}

interface MachineStatusSlice {
  state: MachineState | null;
  heating: string | null;
  temperature: number | null;
  target: number;
}

function SinceShot({ ended }: { ended: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - ended) / 1000));
  return <span className="num" title="Since last shot">+{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</span>;
}

function MachineStatus() {
  const ended = useTelemetrySelector((s) => s.lastShotEnd);
  const { state, heating, temperature, target } = useTelemetrySelector((s): MachineStatusSlice => {
    const m = s.snapshot;
    if (!m) return { state: null, heating: null, temperature: null, target: 0 };
    const state = m.state.state;
    const heating = state === "idle" || state === "heating" || state === "preheating"
      ? heatUpLabel(s.timeToReady, state) : null;
    const group = m.targetGroupTemperature > 25 && m.groupTemperature > 0;
    const current = group ? m.groupTemperature : m.mixTemperature;
    const show = state === "idle" || state === "heating" || state === "preheating";
    return {
      state, heating,
      temperature: show && Number.isFinite(current) && current > 0 ? Math.round(current) : null,
      target: show ? Math.round(group ? m.targetGroupTemperature : m.targetMixTemperature) : 0,
    };
  }, (a, b) => a.state === b.state && a.heating === b.heating &&
    a.temperature === b.temperature && a.target === b.target);

  if (!state) {
    return <span className="status status--off"><span className="status__dot" aria-hidden />Offline</span>;
  }
  if (state === "idle" || state === "heating" || state === "preheating") {
    const ready = !heating && state === "idle";
    return (
      <span className={`status status--matrix status--${ready ? "ready" : "warm"}`}>
        <StateDots ready={ready} temperature={temperature} target={target} />
        <span className="num">{heating ?? stateLabel(state)}</span>
        {ready && ended !== null && <SinceShot ended={ended} />}
        {temperature !== null && <span className="status__temp num">{temperature}°C</span>}
      </span>
    );
  }
  const tone = RESTING.has(state) ? "off" : state === "error" ? "err" : "busy";
  return (
    <span className={`status status--${tone}`}>
      <span className="status__dot" aria-hidden />
      {stateLabel(state)}
    </span>
  );
}

function LiveBrewTab({
  onPickProfiles,
  onPickBeans,
}: {
  onPickProfiles: () => void;
  onPickBeans: () => void;
}) {
  const { data: workflow } = useWorkflow();
  const snapshot = useTelemetrySelector((s) => s.snapshot);
  const weight = useTelemetrySelector((s) => s.scale.weight);
  const weightFlow = useTelemetrySelector((s) => s.scale.weightFlow);
  const scaleConnected = useTelemetrySelector((s) => s.scale.connected);
  const elapsed = useTelemetrySelector((s) => s.elapsed);
  const trace = useTelemetrySelector((s) => s.trace);

  if (!snapshot) return null;
  return (
    <BrewView
      snapshot={snapshot}
      workflow={workflow}
      weight={weight}
      weightFlow={weightFlow}
      scaleConnected={scaleConnected}
      elapsed={elapsed}
      trace={trace}
      onPickProfiles={onPickProfiles}
      onPickBeans={onPickBeans}
    />
  );
}

export default function App() {
  useWorkflowEvents();
  const [launch] = useState(readLaunch);
  const [tab, setTab] = useState<Tab>(launch.tab);
  const [powerRequest, setPowerRequest] = useState<"sleeping" | "idle" | null>(null);
  const [powerError, setPowerError] = useState<string | null>(null);
  // The deep-linked add form opens once; keep ?add=1 until it closes so a
  // mobile camera reload resumes the flow instead of dropping to Brew.
  const [addPending, setAddPending] = useState(launch.add);
  const clearLaunchSearch = () => {
    if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
  };
  const go = (t: Tab) => {
    setAddPending(false);
    clearLaunchSearch();
    setTab(t);
  };
  const settings = useSettings();
  const minShotSeconds = useMinShotSeconds();
  const { data: app } = useDecaidSettings();

  useEffect(() => {
    if (!launch.add && window.location.search) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [launch.add]);

  // Follow Decaid's own theme setting; "system" falls through to the media query.
  useEffect(() => {
    const root = document.documentElement;
    if (!app || app.themeMode === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", app.themeMode);
  }, [app]);

  const hasSnapshot = useTelemetrySelector((s) => s.snapshot !== null);
  const state = useTelemetrySelector((s) => s.snapshot?.state.state);
  const extracting = useTelemetrySelector(
    (s) => !!s.snapshot && EXTRACTING.has(s.snapshot.state.substate),
  );
  const socketOpen = useTelemetrySelector((s) => s.machineSocket === "open");
  const waterStatus = useTelemetrySelector(
    (s) => waterInfo(s.waterLevels, settings.tankFullMm)?.status ?? null,
  );
  const scaleLowBattery = useTelemetrySelector((s) =>
    s.scale.connected && s.scale.battery !== null && s.scale.battery < 25 ? s.scale.battery : null,
  );
  const { finishedId, dismiss, blocked } = useShotFinishedTracking(extracting, minShotSeconds);
  const maintenance = useMaintenance();

  const resting = !!state && RESTING.has(state);
  const changePower = async (next: "sleeping" | "idle") => {
    if (powerRequest) return;
    setPowerRequest(next);
    setPowerError(null);
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(restUrl(`/machine/state/${next}`), {
        method: "PUT",
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Gateway returned ${response.status}`);
      if (next === "sleeping") go("Brew");
    } catch {
      setPowerError(next === "sleeping" ? "Could not put machine to sleep" : "Could not wake machine");
    } finally {
      window.clearTimeout(timeout);
      setPowerRequest(null);
    }
  };
  const showClock = resting && tab === "Brew";
  const pulling = isBrewMode(state) && tab === "Brew" && !finishedId;

  useHeartbeat(resting);
  const pickProfiles = useMemo(() => () => go("Profiles"), []);
  const pickBeans = useMemo(() => () => go("Beans"), []);

  return (
    <div className={`app ${pulling ? "app--pulling" : ""}`}>
      <TelemetryBridge />
      {!showClock && <header className="topbar" aria-hidden={pulling || undefined} inert={pulling}>
        <div className="topbar__id">
          <MachineStatus />
        </div>

        <nav className="topbar__tabs" aria-label="Sections">
          {TABS.map((t) => (
            <button
              type="button"
              key={t}
              className={`tab ${t === tab ? "tab--on" : ""}`}
              aria-current={t === tab ? "page" : undefined}
              onClick={() => go(t)}
            >
              {t}
            </button>
          ))}
        </nav>

        <div className="topbar__end">
          <div className="alerts">
            {blocked && <span className="alert alert--urgent" role="alert">{blocked}</span>}
            {powerError && !pulling && <span className="alert alert--urgent" role="alert">{powerError}</span>}
            {socketOpen ? null : <span className="alert alert--urgent">Gateway offline</span>}
            {waterStatus === "refill" && <span className="alert alert--urgent">Refill water</span>}
            {waterStatus === "low" && <span className="alert">Water low</span>}
            {maintenance.due && (
              <button type="button" className="alert alert--tap" onClick={() => go("Settings")}>
                Clean due
              </button>
            )}
            {scaleLowBattery !== null && (
              <span className="alert">Scale {scaleLowBattery}%</span>
            )}
          </div>
          {/* Sleep stays reachable while heating: that is when you walk away. */}
          {hasSnapshot && !resting && (
            <button type="button" className="util" onClick={() => void changePower("sleeping")} disabled={powerRequest !== null} title="Sleep" aria-label="Sleep">
              <MoonIcon />
            </button>
          )}
        </div>
      </header>}

      {showClock ? (
        <SleepScreen onWake={() => void changePower("idle")} waking={powerRequest !== null} error={powerError} />
      ) : finishedId ? (
        <RateShotView id={finishedId} onDone={dismiss} />
      ) : tab === "Shots" ? (
        <ShotsView />
      ) : tab === "Beans" ? (
        <BeansView
          initialAdd={addPending}
          onAddClosed={() => {
            setAddPending(false);
            clearLaunchSearch();
          }}
        />
      ) : tab === "Profiles" ? (
        <ProfilesView onOneOffLoaded={() => go("Brew")} />
      ) : tab === "Settings" ? (
        <SettingsView state={state} tankFullMm={settings.tankFullMm} onCleaned={() => go("Brew")} />
      ) : !hasSnapshot ? (
        <div className="panel">
          <div className="empty">
            <h2 className="empty__h">Waiting for the machine</h2>
            <p className="empty__p">
              Decaid is not reporting telemetry. Check that it is running and a machine
              is connected, then this fills in on its own.
            </p>
          </div>
        </div>
      ) : (
        <LiveBrewTab
          onPickProfiles={pickProfiles}
          onPickBeans={pickBeans}
        />
      )}
    </div>
  );
}
