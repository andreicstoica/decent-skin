import { memo, useEffect, useState } from "react";
import { useBrewStop } from "../api/useBrewStop";
import { useDeviceConnectionError } from "../api/useDevices";
import { BeanPickerPopover } from "../components/BeanPickerPopover";
import { BrewGraph } from "../components/BrewGraph";
import { isCurrentProfile } from "../api/currentProfile";
import { NumberPadModal, type QuickPreset } from "../components/ui/NumberPadModal";
import { Stepper } from "../components/ui/Stepper";
import { clamp, round, useNudge } from "../components/nudge";
import { FlushPanel, SteamPanel, UtilityReadout, WaterPanel } from "../components/DrinkPanels";
import { useBeanBatch, useGrinder, useUpdateWorkflow, type Workflow } from "../api/useWorkflow";
import { daysAgo, useBeans } from "../api/useBeans";
import { useProfiles, type ProfileRecord } from "../api/useProfiles";
import { useFavorites, useSelectProfile } from "../api/useFavorites";
import { useConnectScale, useTareScale } from "../api/useScaleActions";
import { shortName } from "../api/profileStyle";
import type { TracePoint } from "../api/useShotTrace";
import { isRefillRequired, type WaterInfo } from "../api/useWater";
import { BREW_MODES, isBrewMode, type BrewMode, type MachineSnapshot, type MachineSubstate } from "../api/types";
import { useMachineSettings } from "../api/useDecaidSettings";
import { useCountdown } from "../api/useCountdown";
import { steamStartedCold } from "../api/steamHeat";
import { useTelemetrySelector } from "../api/telemetryStore";
import { usePassed } from "../api/usePassed";
import { useFlushPresets } from "../api/useFlushPresets";
import { ConnectScaleIcon } from "../components/ui/icons";

const PHASE: Partial<Record<MachineSubstate, string>> = {
  preparingForShot: "Preparing",
  preinfusion: "Preinfusion",
  pouring: "Pouring",
  pouringDone: "Finished",
  pausedSteam: "Paused",
  puffing: "Ready to purge",
  cleaningStart: "Cleaning",
  cleaningGroup: "Cleaning",
  cleaingGroup: "Cleaning",
  cleanSoaking: "Soaking",
  cleaningSteam: "Cleaning",
  refillStopped: "Refill stopped",
};

type Mode = BrewMode;

const MODE_LABEL: Record<BrewMode, string> = { espresso: "Espresso", steam: "Steam", hotWater: "Water", flush: "Flush" };
const MODES = BREW_MODES.map((state) => ({ label: MODE_LABEL[state], state }));
const isMode = isBrewMode;

type Channel = "pressure" | "flow" | "weight";
type Slot = "time" | "cup" | "pressure" | "flow" | "weight";

/**
 * Cells are display: contents, so every label sits on one grid row and every
 * number on the next, baseline to baseline, whatever its size.
 */
function Read({
  slot,
  label,
  value,
  channel,
}: {
  slot: Slot;
  label: React.ReactNode;
  value: string;
  channel?: Channel;
}) {
  return (
    <div className={`read__cell read__cell--${slot}`}>
      <span className="read__l">{label}</span>
      <span className={`read__v num ${channel ? `read__v--${channel}` : ""}`}>{value}</span>
    </div>
  );
}

const DOSE = { step: 0.1, min: 5, max: 30, fallback: 18 };
// Yield 0 turns stop-at-weight off, so the stepper never reaches it.
const YIELD = { step: 1, min: 1, max: 200 };

function DoseYield({ dose, yieldTarget }: { dose?: number; yieldTarget?: number }) {
  const update = useUpdateWorkflow();
  const [d, nudgeDose] = useNudge(dose, (targetDoseWeight, settled) =>
    update.mutate({ context: { targetDoseWeight } }, { onSettled: settled }),
  );
  const [y, nudgeYield] = useNudge(yieldTarget || undefined, (targetYield, settled) =>
    update.mutate({ context: { targetYield } }, { onSettled: settled }),
  );
  const [pad, setPad] = useState<"dose" | "yield" | null>(null);

  const doseBase = d ?? DOSE.fallback;
  const yieldBase = y ?? Math.round(doseBase * 2);
  const ratio = d && y ? `1:${(y / d).toFixed(1)}` : null;
  const stepDose = (dir: number) => nudgeDose(clamp(round(doseBase + dir * DOSE.step, 1), DOSE.min, DOSE.max));
  const stepYield = (dir: number) => nudgeYield(clamp(Math.round(yieldBase + dir * YIELD.step), YIELD.min, YIELD.max));

  const dosePresets: QuickPreset[] = [
    { label: "15g", value: 15 },
    { label: "16.5g", value: 16.5 },
    { label: "17.5g", value: 17.5 },
  ];
  const yieldPresets: QuickPreset[] = [
    { label: `1:2 (${Math.round(doseBase * 2)}g)`, value: Math.round(doseBase * 2) },
    { label: `1:2.5 (${Math.round(doseBase * 2.5)}g)`, value: Math.round(doseBase * 2.5) },
    { label: `1:3 (${Math.round(doseBase * 3)}g)`, value: Math.round(doseBase * 3) },
    { label: `1:5 (${Math.round(doseBase * 5)}g)`, value: Math.round(doseBase * 5) },
  ];

  return (
    <>
      <Stepper
        label="Dose"
        value={d ? d.toFixed(1) : "—"}
        unit={d ? "g" : undefined}
        less="Less coffee"
        more="More coffee"
        onLess={doseBase > DOSE.min ? () => stepDose(-1) : undefined}
        onMore={doseBase < DOSE.max ? () => stepDose(1) : undefined}
        onTapValue={() => setPad("dose")}
      />
      <Stepper
        ruled
        label={
          <>
            Yield{ratio && <span className="num stepper__ratio">{ratio}</span>}
          </>
        }
        value={y ? y.toFixed(0) : "—"}
        unit={y ? "g" : undefined}
        less="Less in the cup"
        more="More in the cup"
        onLess={yieldBase > YIELD.min ? () => stepYield(-1) : undefined}
        onMore={yieldBase < YIELD.max ? () => stepYield(1) : undefined}
        onTapValue={() => setPad("yield")}
      />
      {pad === "dose" && (
        <NumberPadModal
          title="Dose"
          unit="g"
          initial={doseBase}
          min={DOSE.min}
          max={DOSE.max}
          allowDecimal
          presets={dosePresets}
          onApply={(v) => nudgeDose(round(v, 1))}
          onClose={() => setPad(null)}
        />
      )}
      {pad === "yield" && (
        <NumberPadModal
          title="Yield"
          unit="g"
          initial={yieldBase}
          min={YIELD.min}
          max={YIELD.max}
          allowDecimal={false}
          presets={yieldPresets}
          onApply={(v) => nudgeYield(round(v, 0))}
          onClose={() => setPad(null)}
        />
      )}
    </>
  );
}

function Grind({ setting, grinderId }: { setting?: string; grinderId?: string }) {
  const update = useUpdateWorkflow();
  const { data: grinder } = useGrinder(grinderId);
  const increment = grinder?.settingSmallStep ?? 0.1;
  const places = increment < 1 ? 1 : 0;
  const parsed = setting === undefined ? NaN : Number.parseFloat(setting);
  const [value, nudge] = useNudge(Number.isFinite(parsed) ? parsed : undefined, (n, settled) =>
    update.mutate({ context: { grinderSetting: n.toFixed(places) } }, { onSettled: settled }),
  );
  const [pad, setPad] = useState(false);
  const base = value ?? 10;
  const step = (direction: number) =>
    nudge(Math.max(0, round(base + direction * increment, places)));

  const grindPresets: QuickPreset[] = [
    { label: "−10", delta: -10 },
    { label: "−5", delta: -5 },
    { label: "−1", delta: -1 },
    { label: "+1", delta: 1 },
    { label: "+5", delta: 5 },
    { label: "+10", delta: 10 },
  ];

  return (
    <>
      <Stepper
        ruled
        label="Grind"
        value={value !== undefined ? value.toFixed(places) : (setting ?? "—")}
        less="Finer"
        more="Coarser"
        onLess={base > 0 ? () => step(-1) : undefined}
        onMore={() => step(1)}
        onTapValue={() => setPad(true)}
      />
      {pad && (
        <NumberPadModal
          title="Grind"
          initial={base}
          min={0}
          max={999}
          allowDecimal={places > 0}
          presets={grindPresets}
          onApply={(v) => nudge(round(v, places))}
          onClose={() => setPad(false)}
        />
      )}
    </>
  );
}

const NOTE_MS = 3000;
// The machine reports several times a second while it runs.
const CONTACT_LOST_MS = 3000;

/**
 * Replace the empty readout with the connection action until a scale reports
 * in. Once connected, keep tare beside the number it acts on.
 */
function InCup({
  weight,
  connected,
  pulling,
  target,
}: {
  weight: number | null;
  connected: boolean;
  pulling: boolean;
  target?: number;
}) {
  const tare = useTareScale();
  const connect = useConnectScale();
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), NOTE_MS);
    return () => clearTimeout(timer);
  }, [note]);

  const onTare = () =>
    tare.mutate(undefined, {
      onSuccess: (result) => setNote(result.ok ? null : result.message),
      onError: () => setNote("Tare failed"),
    });
  const onConnect = () => connect.mutate(undefined, { onError: () => setNote("Scan failed") });

  if (!pulling) {
    return (
      <div className="scale-setup">
        {connected ? (
          <>
            <span className="scale-setup__read">
              <span className="scale-setup__label">Scale</span>
              <span className="num scale-setup__val">
                {weight === null ? "—" : weight.toFixed(1)}
                <span className="scale-setup__unit"> g</span>
              </span>
            </span>
            <button type="button" className="tare" onClick={onTare} disabled={tare.isPending}>Tare</button>
          </>
        ) : (
          <button type="button" className="tare" onClick={onConnect} disabled={connect.isPending}>
            <ConnectScaleIcon />
            {connect.isPending ? "Connecting scale" : "Connect scale"}
          </button>
        )}
        {note && <span className="lbl" role="status">{note}</span>}
      </div>
    );
  }
  const hasTarget = target != null && target > 0;
  return (
    <div className="read__cell read__cell--cup">
      <div className="read__l"><span className="lbl">{hasTarget ? "In cup" : "In cup g"}</span></div>
      <div className="read__cup-row">
        <span className="read__v num read__v--weight" aria-label={hasTarget
          ? `${weight === null ? "no weight" : `${weight.toFixed(1)} grams`}, target ${target} grams`
          : undefined}>
          {weight === null ? "—" : hasTarget ? `${weight.toFixed(1)}g` : weight.toFixed(1)}
          {hasTarget && <span className="read__target"> / {target}g</span>}
        </span>
      </div>
    </div>
  );
}

/**
 * Pinned profiles as a two-column grid, with View all in the last cell. A
 * 1-off shows its badge on the way back; loading any favorite ends the 1-off.
 */
function Favorites({
  workflow,
  locked,
  onPickProfiles,
}: {
  workflow?: Workflow | null;
  locked: boolean;
  onPickProfiles: () => void;
}) {
  const { data: profiles } = useProfiles();
  const { favoriteIds, oneOffReturnId } = useFavorites();
  const select = useSelectProfile();
  const currentTitle = workflow?.profile?.title;
  const isCurrent = (record: ProfileRecord) => isCurrentProfile(record, workflow);

  const byId = new Map((profiles ?? []).map((record) => [record.id, record]));
  const pinned = favoriteIds
    .map((id) => byId.get(id))
    .filter((record): record is ProfileRecord => !!record);
  const returnTo = oneOffReturnId ? byId.get(oneOffReturnId) : undefined;
  const inOneOff = !!oneOffReturnId;
  // The loaded profile is named only when no pinned pill already shows it.
  const unpinned = !!currentTitle && !pinned.some(isCurrent);

  return (
    <section className="favs" aria-label="Profile">
      {(inOneOff || unpinned) && (
        <div className="deck__h">
          {unpinned ? (
            <p className="deck__title truncate" title={currentTitle}>{shortName(currentTitle)}</p>
          ) : (
            <span />
          )}
          {inOneOff && (
            <button
              type="button"
              className="oneoff"
              onClick={() => returnTo && select.mutate({ record: returnTo, recallFrom: workflow?.context })}
              disabled={!returnTo || locked || select.isPending}
              title={returnTo ? `Return to ${shortName(returnTo.profile.title)}` : undefined}
            >
              <span className="oneoff__badge">1-off</span>
              {returnTo && <span className="oneoff__l">Return</span>}
            </button>
          )}
        </div>
      )}
      <div className="favs__grid" role="group" aria-label="Favorite profiles">
        {pinned.map((record) => {
          const on = isCurrent(record);
          const loading = select.isPending && select.variables?.record.id === record.id;
          return (
            <button
              type="button"
              key={record.id}
              className={`fav ${on ? "fav--on" : ""} ${loading ? "fav--loading" : ""}`}
              aria-pressed={on}
              onClick={() => !on && select.mutate({ record, recallFrom: workflow?.context })}
              disabled={locked || select.isPending}
              title={record.profile.title}
            >
              <span className="truncate">{shortName(record.profile.title)}</span>
            </button>
          );
        })}
        <button type="button" className="fav fav--all" onClick={onPickProfiles}>
          {pinned.length === 0 ? "Pin up to 5 favorites" : "View all"}
        </button>
      </div>
      {select.isError && <p className="err" role="alert">Could not finish loading the profile. Try again.</p>}
    </section>
  );
}

interface BrewViewProps {
  snapshot: MachineSnapshot;
  workflow: Workflow | null | undefined;
  water?: WaterInfo | null;
  tankFullMm?: number;
  weight: number | null;
  weightFlow: number | null;
  scaleConnected: boolean;
  elapsed: number;
  trace: TracePoint[];
  onPickProfiles: () => void;
  onPickBeans: () => void;
  onOpenSettings?: () => void;
}

const BrewDeck = memo(function BrewDeck({
  state,
  workflow,
  takeover,
  flushing,
  pane,
  setPane,
  stop,
  stopping,
  profileUploadFailed,
  onPickProfiles,
  onPickBeans,
}: {
  state: MachineSnapshot["state"]["state"];
  workflow: Workflow | null | undefined;
  takeover: boolean;
  flushing: boolean;
  pane: Mode;
  setPane: (mode: Mode) => void;
  stop: () => void;
  stopping: boolean;
  profileUploadFailed: boolean;
  onPickProfiles: () => void;
  onPickBeans: () => void;
}) {
  const ctx = workflow?.context;
  const flush = useFlushPresets(workflow?.rinseData);
  const { data: batch } = useBeanBatch(ctx?.beanBatchId);
  const { data: allBeans } = useBeans();
  const cachedBatch = ctx?.beanBatchId
    ? allBeans?.flatMap((item) => item.batches).find((b) => b.id === ctx.beanBatchId)
    : undefined;
  const roastDate = batch?.roastDate ?? cachedBatch?.roastDate;
  const roast = roastDate ? daysAgo(roastDate) : null;
  const beanMeta = [ctx?.coffeeRoaster, roast].filter(Boolean).join(" • ");

  return (
    <div className="deck" aria-hidden={takeover || undefined} inert={takeover}>
      {!takeover && profileUploadFailed && (
        <p className="err brew__profile-error" role="alert">
          Decaid could not load the profile. Don’t start a shot until the upload succeeds.
        </p>
      )}
      <div className="deck__top">
        <BeanPickerPopover
          coffeeName={ctx?.coffeeName}
          beanMeta={beanMeta}
          activeBatchId={ctx?.beanBatchId}
          onPickBeans={onPickBeans}
        />

        <div className="modebar" role="group" aria-label="Mode">
          {MODES.map((mode) => {
            const running = state === mode.state;
            const shown = pane === mode.state;
            return (
              <button
                type="button"
                key={mode.state}
                className={`modebar__b ${running ? "modebar__b--run" : shown ? "modebar__b--on" : ""}`}
                aria-pressed={shown}
                aria-label={running ? `Stop ${mode.label.toLowerCase()}` : undefined}
                disabled={running && stopping}
                onClick={() => (running ? stop() : setPane(mode.state))}
              >
                {running ? (
                  stopping ? "Stopping…" : "Stop"
                ) : (
                  mode.label
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="deck__body">
        {pane === "espresso" ? (
          <div className="deck__espresso">
            <Favorites
              workflow={workflow}
              locked={state === "espresso"}
              onPickProfiles={onPickProfiles}
            />
            <section className="deck__dials" aria-label="Recipe">
              <div className="dials">
                <DoseYield dose={ctx?.targetDoseWeight} yieldTarget={ctx?.targetYield} />
                <Grind setting={ctx?.grinderSetting} grinderId={ctx?.grinderId} />
              </div>
            </section>
          </div>
        ) : pane === "steam" ? (
          <SteamPanel />
        ) : pane === "hotWater" ? (
          <WaterPanel />
        ) : (
          <FlushPanel flushing={flushing} flush={flush} />
        )}
      </div>
    </div>
  );
});

/**
 * The group head buttons start every mode, so the mode bar only picks which
 * settings the deck shows. A running mode takes over the screen without
 * changing that choice, so the deck returns to the pane the user left.
 */
export function BrewView({
  snapshot,
  workflow,
  water,
  tankFullMm,
  weight,
  weightFlow,
  scaleConnected,
  elapsed,
  trace,
  onPickProfiles,
  onPickBeans,
  onOpenSettings,
}: BrewViewProps) {
  const ctx = workflow?.context;
  const { data: machine } = useMachineSettings();
  const { state, substate } = snapshot.state;
  const mode = state === "steamRinse" ? "steam" : isMode(state) ? state : null;
  // The DE1 reports the purge as pouringDone. Puffing comes before it: small
  // puffs that go on until a second stop, so milk is never hit by the purge.
  const purging = state === "steamRinse" || (state === "steam" && substate === "pouringDone");
  const awaitingPurge = state === "steam" && substate === "puffing";
  const { stop, stopping, stopError } = useBrewStop(mode, purging, awaitingPurge);
  const steamStartTemperature = useTelemetrySelector((s) => s.steamStartTemperature);
  const steamTarget = workflow?.steamSettings?.targetTemperature;
  const coldSteam = mode === "steam" && steamStartedCold(steamStartTemperature, steamTarget)
    ? `Steam was still warming up (${Math.round(steamStartTemperature)} of ${steamTarget}°C). It may start weak.` : null;
  const contactLost = usePassed(mode && snapshot.timestamp, CONTACT_LOST_MS);
  const profileUploadFailed = useDeviceConnectionError()?.kind === "profileUploadFailed";
  const flushing = mode === "flush";
  const [pane, setPane] = useState<Mode>("espresso");

  // Flush has a software fallback; steam and hot water are timed by the DE1.
  const flushSeconds = workflow?.rinseData?.duration ?? machine?.flushTimeout ?? 0;
  const flushLeft = useCountdown(flushing, flushSeconds, () => void stop());

  const pulling = mode === "espresso";
  const takeover = mode !== null;
  const runningUtility = mode === "espresso" ? null : mode;
  const idleUtility = !takeover && pane !== "espresso";
  const refillBlocked = !takeover && (isRefillRequired(water?.status, state));
  const waterLow = !takeover && !refillBlocked && water?.status === "low";

  if (refillBlocked) {
    const levelNote = water
      ? `${Math.round(water.fraction * 100)}% · ${water.currentLevel.toFixed(0)}${tankFullMm ? ` / ${tankFullMm}` : ""} mm (alert at ${water.refillLevel.toFixed(0)} mm)`
      : "Machine reported low water.";
    return (
      <div className="panel">
        <div className="empty water-block" role="alert">
          <span className="tag tag--urgent">Refill required</span>
          <h2 className="empty__h">Refill water tank</h2>
          <p className="empty__p">
            Brewing is paused until the tank is above the refill level.
          </p>
          <p className="row__sub num">{levelNote}</p>
          {onOpenSettings && (
            <button type="button" className="btn btn--quiet" onClick={onOpenSettings}>
              Tank settings
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`brew ${takeover ? "brew--pulling" : ""} ${runningUtility ? "brew--takeover" : ""} ${idleUtility ? "brew--utility" : ""}`}>
      {waterLow && water && (
        <div className="water-warn" role="status">
          <span className="water-warn__dot" aria-hidden="true" />
          <span className="water-warn__text">
            Water tank low <span className="num">({Math.round(water.fraction * 100)}% · {water.currentLevel.toFixed(0)} mm)</span> — refill soon.
          </span>
          {onOpenSettings && (
            <button type="button" className="btn btn--quiet btn--compact" onClick={onOpenSettings}>
              Tank
            </button>
          )}
        </div>
      )}
      <BrewDeck
        state={state}
        workflow={workflow}
        takeover={takeover}
        flushing={flushing}
        pane={pane}
        setPane={setPane}
        stop={() => void stop()}
        stopping={stopping}
        profileUploadFailed={profileUploadFailed}
        onPickProfiles={onPickProfiles}
        onPickBeans={onPickBeans}
      />

      {runningUtility ? <UtilityReadout key={runningUtility} mode={runningUtility}
        duration={runningUtility === "steam" ? workflow?.steamSettings?.duration : workflow?.hotWaterData?.duration}
        flushLeft={flushLeft} weight={scaleConnected ? weight : null} onStop={() => void stop()}
        stopping={stopping} purging={purging} awaitingPurge={awaitingPurge} reportedAt={snapshot.timestamp} contactLost={contactLost} stopError={stopError} note={coldSteam} /> : idleUtility ? null : <div className="live">
        <BrewGraph workflow={workflow} trace={trace} live={pulling} elapsed={elapsed} timestamp={pulling ? snapshot.timestamp : ""}>
          {(ghost) => !pulling ? (
            <div className="brew-plan">
              <div className="brew-plan__key">
                <span className="lbl">Pressure (bar)</span>
                <span className="lbl">Flow (mL/s)</span>
                {ghost}
              </div>
              <InCup weight={weight} connected={scaleConnected} pulling={false} />
            </div>
          ) : (
            <div className="read">
              <Read slot="time" label={<span className="lbl">{PHASE[snapshot.state.substate] ?? "Time"} s</span>} value={elapsed.toFixed(1)} />
              <InCup weight={weight} connected={scaleConnected} pulling={pulling} target={ctx?.targetYield} />
              {ghost}
              <Read slot="pressure" label={<span className="lbl">Pressure bar</span>} value={snapshot.pressure.toFixed(1)} channel="pressure" />
              <Read slot="flow" label={<span className="lbl">Flow mL/s</span>} value={snapshot.flow.toFixed(1)} channel="flow" />
              <Read slot="weight" label={<span className="lbl">Weight flow g/s</span>} value={weightFlow?.toFixed(1) ?? "—"} channel="weight" />
            </div>
          )}
        </BrewGraph>
      </div>}
    </div>
  );
}
