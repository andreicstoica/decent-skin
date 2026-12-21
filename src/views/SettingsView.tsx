import { useId, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { restUrl } from "../api/gateway";
import { DEFAULTS, useSaveSettings, useSettings } from "../api/useSettings";
import {
  useDecaidSettings,
  useMachineSettings,
  useSaveDecaidSettings,
  useSaveMachineSettings,
} from "../api/useDecaidSettings";
import type { MachineState } from "../api/types";
import { useWaterFromStore } from "../api/telemetryStore";
import { isRefillRequired, type useWater } from "../api/useWater";
import { useWorkflow } from "../api/useWorkflow";
import { useAddGrinder, useGrinders, useSelectGrinder, type GrinderRecord } from "../api/useGrinders";
import { usePresenceSettings, useSavePresenceSettings } from "../api/usePresence";
import { updateNotice, useDecaidUpdateControls } from "../api/useDecaidUpdate";
import { Cleaning, Tank } from "./WaterView";
import { DeviceSettings } from "../components/DeviceSettings";
import { PluginSettings } from "../components/PluginSettings";
import { CUBBY_VERSION, installedVersionNote } from "../api/skinVersion";
import { WakeSchedules } from "../components/WakeSchedules";
import { UpdateRow } from "../components/ui/UpdateRow";
import { InUseBadge } from "../components/ui/InUseBadge";
import { NumberSlider } from "../components/ui/NumberSlider";
import { BackButton } from "../components/ui/BackButton";
import { ChevronRightIcon, DevicesIcon, GaugeIcon, MaintenanceIcon, MoonIcon, PluginsIcon, SettingsIcon } from "../components/ui/icons";

declare global {
  interface Window {
    __DECENT_HOST__?: unknown;
    decentApp?: {
      switchSkin?: (skinId: string) => boolean;
      exitToDashboard?: () => void;
    };
  }
}

interface InstalledSkin {
  id: string;
  name: string;
  version?: string;
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="group">
      <div className="group__h">
        <h2 className="lbl">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function Row({
  label,
  unit,
  control,
}: {
  label: string;
  unit?: string;
  control: (ids: { id: string; labelId: string }) => React.ReactNode;
}) {
  const id = useId();
  const labelId = `${id}-label`;
  return (
    <div className="field">
      <div className="field__label">
        <label className="row__title" id={labelId} htmlFor={id}>
          {label}
          {unit && <span className="field__unit">{unit}</span>}
        </label>
      </div>
      {control({ id, labelId })}
    </div>
  );
}

function Toggle({ id, on, onChange, disabled }: { id: string; on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <input type="checkbox" role="switch" id={id} className="setting-switch"
      checked={on} disabled={disabled} onChange={(event) => onChange(event.currentTarget.checked)} />
  );
}

function Choice<T extends string>({
  labelId,
  value,
  options,
  onChange,
}: {
  labelId: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="seg" role="group" aria-labelledby={labelId}>
      {options.map(([v, label]) => (
        <button
          type="button"
          key={v}
          className={`seg__b ${v === value ? "seg__b--on" : ""}`}
          aria-pressed={v === value}
          onClick={() => v !== value && onChange(v)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

interface SkinUpdateResult {
  item: string;
  status: "updated" | "alreadyCurrent" | "failed";
  error?: string;
}

export function CubbyUpdates() {
  const client = useQueryClient();
  const { data: skins } = useInstalledSkins();
  const versionNote = installedVersionNote(CUBBY_VERSION, skins?.find((s) => s.id === "decent-skin")?.version);
  const { data: app } = useDecaidSettings();
  const save = useSaveDecaidSettings();
  const check = useMutation({
    mutationFn: async (): Promise<SkinUpdateResult[] | null> => {
      const response = await fetch(restUrl("/webui/skins/update"), {
        method: "POST",
        redirect: "error",
        headers: { Accept: "application/json" },
      });
      if (response.status === 401 || response.status === 403) {
        throw new Error("Decaid blocked this check. Use Skins → Check for updates in the Decaid launcher.");
      }
      if (!response.ok) throw new Error("Could not check for updates. Try again from the Decaid launcher.");
      if (!response.headers.get("content-type")?.includes("application/json")) {
        throw new Error("Decaid did not return an update status. Check from the Decaid launcher.");
      }
      const body = (await response.json()) as { results?: SkinUpdateResult[] };
      return body.results ?? null;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["decaid-skins"] }),
  });
  const cubby = check.data?.find(({ item }) => item === "decent-skin");
  const failures = check.data?.filter(({ status }) => status === "failed") ?? [];
  const summary = cubby?.status === "updated"
    ? "Cubby updated. Reopen it to load the new version."
    : cubby?.status === "alreadyCurrent"
      ? "Cubby is up to date."
      : cubby ? null : check.data
        ? "Decaid did not report an update status for Cubby. Make sure it was installed via GitHub Release."
        : "Check complete. This version of Decaid did not report individual skin results.";

  return (
    <Group title="Cubby">
      <div className="field">
        <div className="field__label">
          <span className="row__title">Version</span>
          {versionNote && <span className="row__sub">{versionNote}</span>}
        </div>
        <span className="num">{CUBBY_VERSION}</span>
      </div>
      {typeof app?.automaticUpdateCheck === "boolean" && (
        <Row
          label="Automatic updates"
          control={({ id }) => (
            <Toggle id={id} on={app.automaticUpdateCheck} disabled={save.isPending}
              onChange={(automaticUpdateCheck) => save.mutate({ automaticUpdateCheck })} />
          )}
        />
      )}
      <UpdateRow title="Skin updates" description="Checks for and installs available skin updates."
        actions={<button type="button" className="btn btn--quiet btn--compact" aria-disabled={check.isPending}
          onClick={() => { if (!check.isPending) check.mutate(); }}>Check for updates</button>}>
        {check.isPending && <p className="row__sub status-shimmer">Checking…</p>}
        {check.isError && (
          <p className="err">
            {check.error instanceof TypeError
              ? "Could not reach the update service from Cubby. Try in the Decaid launcher."
              : check.error.message}
          </p>
        )}
        {check.isSuccess && (
          <>
            {summary && <p className="row__sub">{summary}</p>}
            {failures.map(({ item, error }) => <p className="err" key={item}>{item === "decent-skin" ? "Cubby" : item}: {error ?? "Update failed."}</p>)}
          </>
        )}
      </UpdateRow>
      {save.isError && <p className="err" role="alert">Could not save automatic updates. Try in Decaid settings.</p>}
    </Group>
  );
}

function PresenceSettings() {
  const { data } = usePresenceSettings();
  const save = useSavePresenceSettings();
  if (!data) return null;
  return (
    <Group title="Sleep">
      <NumberSlider
        variant="field"
        label="Auto-sleep after"
        unit="min"
        value={data.sleepTimeoutMinutes}
        defaultValue={30}
        range={{ min: 0, max: 240, step: 5, places: 0 }}
        zeroLabel="Off"
        disabled={save.isPending}
        onCommit={(sleepTimeoutMinutes, settled) =>
          save.mutate(
            { sleepTimeoutMinutes: Math.round(Math.min(240, Math.max(0, sleepTimeoutMinutes))) },
            { onSettled: settled },
          )
        }
      />
      <p className="row__sub">Set auto-sleep to Off to keep the machine awake.</p>
      <Row
        label="Detect presence"
        control={({ id }) => (
          <Toggle
            id={id}
            on={data.userPresenceEnabled}
            disabled={save.isPending}
            onChange={(userPresenceEnabled) => save.mutate({ userPresenceEnabled })}
          />
        )}
      />
      {save.isError && <p className="err" role="alert">Could not save presence settings.</p>}
    </Group>
  );
}

export function DecaidUpdates() {
  const { update, pending, busy, connected, command, commandError } = useDecaidUpdateControls();
  const notice = updateNotice(update);
  const phase = update?.phase;
  const status = pending === "check" || phase === "checking" ? "Checking for updates…"
    : pending === "install" ? "Requesting installation…"
    : phase === "downloading" ? `Downloading${typeof update?.progress === "number" ? ` • ${Math.round(update.progress * 100)}%` : "…"}`
    : phase === "installing" ? "Follow the installer on your tablet."
    : phase === "idle" ? "No update available from the last check."
    : notice?.text;
  const error = commandError?.reason === "local_approval_required"
    ? "Allow Decaid to install apps on the tablet, then press Install update again."
    : commandError?.error ?? (phase === "error" ? update?.error : null);
  const url = commandError?.url ?? notice?.url;
  const inFlight = pending === "check" || pending === "install" || phase === "checking" || phase === "downloading";
  return (
    <Group title="Decaid updates">
      <UpdateRow title="Decaid app" description={update?.currentVersion ? `Version ${update.currentVersion}` : "Check for a newer version of Decaid."}
        actions={<>
          <button type="button" className="btn btn--quiet btn--compact" aria-disabled={!connected || busy}
            onClick={() => { if (connected && !busy) command("check"); }}>Check for updates</button>
          {update?.installable && (phase === "available" || phase === "downloading" || phase === "installing") && <button type="button" className="btn btn--compact"
            aria-disabled={!connected || busy} onClick={() => { if (connected && !busy) command("install"); }}>Install update</button>}
        </>}>
        {status && <p className={`row__sub ${inFlight ? "status-shimmer" : ""}`}>{status}</p>}
        {error && <p className={commandError?.reason === "local_approval_required" ? "row__sub" : "err"}>{error}</p>}
        {!connected && <p className="row__sub">Connect to Decaid to use its updater.</p>}
        {url && <a className="update-link" href={url} rel="noreferrer">View release</a>}
      </UpdateRow>
    </Group>
  );
}

function useInstalledSkins() {
  return useQuery({
    queryKey: ["decaid-skins"],
    queryFn: async (): Promise<InstalledSkin[]> => {
      const res = await fetch(restUrl("/webui/skins"));
      return res.ok ? ((await res.json()) as InstalledSkin[]) : [];
    },
    staleTime: 60_000,
  });
}

function SkinSwitcher() {
  const { data: skins } = useInstalledSkins();

  const others = (skins ?? []).filter((s) => s.id !== "decent-skin");

  const [switchNote, setSwitchNote] = useState(false);
  // Only Decaid's own webview can switch skins. Restarting the skin server from
  // a browser stops every skin port, after which Decaid refuses the restart.
  const openSkin = (skinId: string) => {
    setSwitchNote(!window.decentApp?.switchSkin?.(skinId));
  };

  return (
    <Group title="Decaid launcher">
      <div className="skins__row">
        {others.map((s) => (
          <button
            type="button"
            key={s.id}
            className="btn btn--quiet"
            onClick={() => openSkin(s.id)}
          >
            {s.name}
          </button>
        ))}
        <a
          className="btn btn--quiet"
          href={restUrl("/plugins/settings.reaplugin/ui?backName=Cubby")}
          onClick={(event) => {
            if (!window.__DECENT_HOST__ || !window.decentApp?.exitToDashboard) return;
            event.preventDefault();
            window.decentApp.exitToDashboard();
          }}
        >
          Decaid settings
        </a>
      </div>
      {switchNote && <p className="row__sub section__hint">Switch skins from the Decaid app on the tablet.</p>}
    </Group>
  );
}

function grinderDetail(g: GrinderRecord) {
  const step = g.settingSmallStep ? `${g.settingSmallStep} step` : null;
  return [g.burrs, step].filter(Boolean).join(" • ");
}

function AddGrinderForm({ onDone }: { onDone: () => void }) {
  const add = useAddGrinder();
  const [model, setModel] = useState("");
  const [burrs, setBurrs] = useState("");
  const [step, setStep] = useState("");
  const modelId = useId();
  const burrsId = useId();
  const stepId = useId();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!model.trim() || add.isPending) return;
    const smallStep = Number.parseFloat(step);
    add.mutate(
      {
        model,
        burrs,
        settingSmallStep: Number.isFinite(smallStep) && smallStep > 0 ? smallStep : undefined,
      },
      { onSuccess: onDone },
    );
  };

  return (
    <form className="grinderform" onSubmit={submit}>
      <div className="field field--text">
        <label className="field__label row__title" htmlFor={modelId}>Model</label>
        <input
          id={modelId}
          className="field__in field__in--text"
          value={model}
          onChange={(e) => setModel(e.target.value)}
          placeholder="Niche Zero"
          autoComplete="off"
          required
        />
      </div>
      <div className="field field--text">
        <label className="field__label row__title" htmlFor={burrsId}>
          Burrs <span className="field__unit">optional</span>
        </label>
        <input
          id={burrsId}
          className="field__in field__in--text"
          value={burrs}
          onChange={(e) => setBurrs(e.target.value)}
          placeholder="SSP 64mm"
          autoComplete="off"
        />
      </div>
      <div className="field">
        <label className="field__label row__title" htmlFor={stepId}>
          Small step <span className="field__unit">optional</span>
        </label>
        <input
          id={stepId}
          className="field__in num"
          type="number"
          inputMode="decimal"
          step="any"
          min={0}
          value={step}
          onChange={(e) => setStep(e.target.value)}
          placeholder="0.1"
        />
      </div>
      <div className="actions">
        <button type="button" className="btn btn--quiet" onClick={onDone}>Cancel</button>
        <button type="submit" className="btn actions__end" disabled={!model.trim() || add.isPending}>
          {add.isPending ? "Saving…" : "Save and use"}
        </button>
      </div>
      {add.isError && <p className="err" role="alert">Could not save the grinder.</p>}
    </form>
  );
}

function GrinderSetup() {
  const { data: grinders } = useGrinders();
  const { data: workflow } = useWorkflow();
  const select = useSelectGrinder();
  const [adding, setAdding] = useState(false);
  const ctx = workflow?.context;
  const isActive = (g: GrinderRecord) =>
    ctx?.grinderId ? g.id === ctx.grinderId : !!ctx?.grinderModel && g.model === ctx.grinderModel;

  return (
    <section className="group">
      <div className="group__h">
        <h2 className="lbl">Grinder</h2>
        {!adding && (
          <button type="button" className="btn btn--quiet btn--compact" onClick={() => setAdding(true)}>
            Add grinder
          </button>
        )}
      </div>

      {grinders && grinders.length > 0 && (
        <div className="grinders" role="group" aria-label="Saved grinders">
          {grinders.map((g) => {
            const on = isActive(g);
            const detail = grinderDetail(g);
            return (
              <button
                type="button"
                key={g.id}
                className={`grinder ${on ? "grinder--on" : ""}`}
                aria-current={on ? "true" : undefined}
                disabled={select.isPending}
                onClick={() => !on && select.mutate(g)}
              >
                <span className="grinder__text">
                  <span className="grinder__model truncate">{g.model}</span>
                  {detail && <span className="grinder__detail truncate">{detail}</span>}
                </span>
                {on && <InUseBadge />}
              </button>
            );
          })}
        </div>
      )}

      {grinders && grinders.length === 0 && !adding && (
        <p className="row__sub section__empty">Add the grinder you use so each shot records it.</p>
      )}

      {adding && <AddGrinderForm onDone={() => setAdding(false)} />}
      {select.isError && <p className="err" role="alert">Could not switch grinder.</p>}
    </section>
  );
}

const sections = [
  ["System & updates", SettingsIcon],
  ["Devices", DevicesIcon],
  ["Brewing", GaugeIcon],
  ["Maintenance", MaintenanceIcon],
  ["Sleep & wake", MoonIcon],
  ["Plugins", PluginsIcon],
] as const;
export type SettingsSection = typeof sections[number][0];

export function SettingsView({
  section,
  onSection,
  state,
  water,
  tankFullMm,
  onCleaned,
}: {
  section: SettingsSection | null;
  onSection: (section: SettingsSection | null) => void;
  state?: MachineState;
  water?: ReturnType<typeof useWater>;
  tankFullMm: number;
  /** After a finished clean, so the user lands back on their recipe. */
  onCleaned?: () => void;
}) {
  const liveWater = useWaterFromStore(tankFullMm);
  const effectiveWater = water === undefined ? liveWater : water;
  const skin = useSettings();
  const saveSkin = useSaveSettings();
  const { data: app } = useDecaidSettings();
  const saveApp = useSaveDecaidSettings();
  const { data: machine } = useMachineSettings();
  const saveMachine = useSaveMachineSettings();
  const current = section ?? sections[0][0];

  return (
    <div className={`settings ${section ? "settings--detail" : ""}`}>
      <nav className="settings__nav" aria-label="Settings sections">
        {sections.map(([name, Icon]) => (
          <button key={name} type="button" className="settings__link"
            aria-current={current === name ? "page" : undefined} onClick={() => onSection(name)}>
            <Icon />{name}<ChevronRightIcon />
          </button>
        ))}
      </nav>
      <div className="settings__detail">
        <div className="settings__back">
          <BackButton aria-label="Back to settings" onClick={() => onSection(null)}>Settings</BackButton>
        </div>
        <div className="settings__page" hidden={current !== "Devices"}>
          <DeviceSettings />
          <GrinderSetup />
          {machine && (
            <Group title="Machine">
              <NumberSlider
                variant="field"
                label="Fan threshold"
                unit="°C"
                value={machine.fan}
                defaultValue={55}
                range={{ min: Math.min(30, Math.floor(machine.fan)), max: Math.max(65, Math.ceil(machine.fan)), step: 1, places: 0 }}
                disabled={saveMachine.isPending}
                onCommit={(fan, settled) => saveMachine.mutate({ fan }, { onSettled: settled })}
              />
              {saveMachine.isError && <p className="err" role="alert">Could not save the fan threshold.</p>}
            </Group>
          )}
        </div>
        <div className="settings__page" hidden={current !== "System & updates"}>
          {app && (
            <Group title="Decaid preferences">
              <Row
                label="Theme"
                control={({ labelId }) => (
                  <Choice
                    labelId={labelId}
                    value={app.themeMode}
                    options={[
                      ["system", "System"],
                      ["light", "Light"],
                      ["dark", "Dark"],
                    ] as const}
                    onChange={(themeMode) => saveApp.mutate({ themeMode })}
                  />
                )}
              />
              <Row
                label="Gateway mode"
                control={({ labelId }) => (
                  <Choice
                    labelId={labelId}
                    value={app.gatewayMode}
                    options={[
                      ["disabled", "Off"],
                      ["tracking", "Tracking"],
                      ["full", "Full"],
                    ] as const}
                    onChange={(gatewayMode) => saveApp.mutate({ gatewayMode })}
                  />
                )}
              />
              <Row
                label="Keep screen awake"
                control={({ id }) => (
                  <Toggle id={id} on={app.keepAwake} onChange={(keepAwake) => saveApp.mutate({ keepAwake })} />
                )}
              />
              {saveApp.isError && <p className="err" role="alert">Could not save Decaid settings.</p>}
            </Group>
          )}
          <DecaidUpdates />
          <CubbyUpdates />
          <SkinSwitcher />
        </div>
        <div className="settings__page" hidden={current !== "Brewing"}>
          {app && (
            <Group title="Scale">
              {app.scalePowerMode && (
                <Row
                  label="Scale when machine sleeps"
                  control={({ labelId }) => (
                    <Choice
                      labelId={labelId}
                      value={app.scalePowerMode ?? "disabled"}
                      options={[
                        ["disabled", "Leave on"],
                        ["displayOff", "Display off"],
                        ["disconnect", "Disconnect"],
                      ] as const}
                      onChange={(scalePowerMode) => saveApp.mutate({ scalePowerMode })}
                    />
                  )}
                />
              )}
              <Row
                label="Require scale to brew"
                control={({ id }) => (
                  <Toggle
                    id={id}
                    on={app.blockOnNoScale}
                    onChange={(blockOnNoScale) => saveApp.mutate({ blockOnNoScale })}
                  />
                )}
              />
              {app.blockTareDuringShot !== undefined && (
                <Row
                  label="Block tare during shot"
                  control={({ id }) => (
                    <Toggle
                      id={id}
                      on={Boolean(app.blockTareDuringShot)}
                      onChange={(blockTareDuringShot) => saveApp.mutate({ blockTareDuringShot })}
                    />
                  )}
                />
              )}
              <Row
                label="Stop hot water at weight"
                control={({ id }) => (
                  <Toggle
                    id={id}
                    on={app.stopHotWaterAtWeight}
                    onChange={(stopHotWaterAtWeight) => saveApp.mutate({ stopHotWaterAtWeight })}
                  />
                )}
              />
              {saveApp.isError && <p className="err" role="alert">Could not save Decaid settings.</p>}
            </Group>
          )}

          <Group title="Shot log">
            <NumberSlider
              variant="field"
              label="Ignore shots under"
              unit="s"
              value={skin.minShotSeconds}
              defaultValue={DEFAULTS.minShotSeconds}
              range={{ min: 0, max: 60, step: 1, places: 0 }}
              zeroLabel="Off"
              disabled={saveSkin.isPending}
              onCommit={(minShotSeconds, settled) =>
                saveSkin.mutate(
                  { minShotSeconds: Math.round(Math.min(60, Math.max(0, minShotSeconds))) },
                  { onSettled: settled },
                )
              }
            />
            <p className="row__sub">Shorter shots are deleted without a rating. Choose Off to keep every shot.</p>
            {saveSkin.isError && saveSkin.variables.minShotSeconds !== undefined && <p className="err" role="alert">Could not save the shot duration.</p>}
          </Group>
        </div>
        <div className="settings__page" hidden={current !== "Maintenance"}>
          <Tank water={effectiveWater} tankFullMm={tankFullMm}>
            <NumberSlider
              variant="field"
              label="Full tank depth"
              unit="mm"
              value={skin.tankFullMm}
              defaultValue={DEFAULTS.tankFullMm}
              range={{ min: Math.min(30, Math.floor(skin.tankFullMm)), max: Math.max(120, Math.ceil(skin.tankFullMm)), step: 1, places: 0 }}
              disabled={saveSkin.isPending}
              onCommit={(tankFullMm, settled) => saveSkin.mutate({ tankFullMm }, { onSettled: settled })}
            />
            {saveSkin.isError && saveSkin.variables.tankFullMm !== undefined && <p className="err" role="alert">Could not save the tank depth.</p>}
          </Tank>
          {state && (
            <Cleaning state={state} refillRequired={isRefillRequired(effectiveWater?.status, state)} onCleaned={onCleaned} />
          )}
        </div>
        <div className="settings__page" hidden={current !== "Sleep & wake"}>
          <PresenceSettings />
          <WakeSchedules />
        </div>
        <div className="settings__page" hidden={current !== "Plugins"}>
          <PluginSettings />
        </div>
      </div>
    </div>
  );
}
