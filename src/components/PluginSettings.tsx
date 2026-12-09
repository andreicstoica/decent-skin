import { useId, useState, type FormEvent } from "react";
import { restUrl } from "../api/gateway";
import {
  isSecureMarker,
  pluginSourceLabel,
  settingLabel,
  usePluginSettings,
  usePlugins,
  useSavePluginSettings,
  useTogglePlugin,
  type PluginRecord,
  type PluginSettingSchema,
  type PluginSettingsValues,
} from "../api/usePlugins";

function PluginDetailPanel({ plugin }: { plugin: PluginRecord }) {
  const baseId = useId();
  const entries = Object.entries(plugin.settings ?? {});
  const hasSettings = entries.length > 0;
  const settings = usePluginSettings(hasSettings ? plugin.id : null);
  const save = useSavePluginSettings();

  const [dirty, setDirty] = useState<Record<string, unknown>>({});
  const [validationError, setValidationError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const source = pluginSourceLabel(plugin.source);
  const permissions = plugin.permissions ?? [];
  const stored = settings.data ?? {};
  const dirtyKeys = Object.keys(dirty);

  const setField = (key: string, value: unknown) => {
    setSavedNotice(false);
    setValidationError(null);
    setDirty((prev) => ({ ...prev, [key]: value }));
  };

  const unsetField = (key: string) => {
    setSavedNotice(false);
    setValidationError(null);
    setDirty((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!dirtyKeys.length || save.isPending) return;

    const patch: PluginSettingsValues = {};
    for (const [key, schema] of entries) {
      if (!(key in dirty)) continue;
      const raw = dirty[key];

      if (schema.secure) {
        if (raw === null) {
          patch[key] = null;
        } else if (typeof raw === "string" && raw.trim()) {
          patch[key] = raw.trim();
        }
        continue;
      }

      if (schema.type === "boolean") {
        patch[key] = Boolean(raw);
      } else if (schema.type === "number") {
        const text = typeof raw === "string" ? raw.trim() : String(raw ?? "").trim();
        if (!text) {
          patch[key] = null;
        } else {
          const parsed = Number(text);
          if (!Number.isFinite(parsed)) {
            setValidationError(`Enter a valid number for ${settingLabel(key, schema)}.`);
            return;
          }
          patch[key] = parsed;
        }
      } else if (schema.type === "enum") {
        const text = typeof raw === "string" ? raw : "";
        patch[key] = text || null;
      } else {
        const text = typeof raw === "string" ? raw.trim() : "";
        patch[key] = text || null;
      }
    }

    if (!Object.keys(patch).length) {
      setDirty({});
      return;
    }

    setValidationError(null);
    save.mutate(
      { id: plugin.id, patch },
      {
        onSuccess: () => {
          setDirty({});
          setSavedNotice(true);
        },
      },
    );
  };

  const renderControl = (key: string, schema: PluginSettingSchema) => {
    const id = `${baseId}-${key}`;
    const labelId = `${id}-label`;
    const label = settingLabel(key, schema);
    const current = stored[key];

    if (schema.type === "boolean") {
      const val =
        key in dirty
          ? Boolean(dirty[key])
          : typeof current === "boolean"
            ? current
            : Boolean(schema.default);
      return (
        <div className="field" key={key}>
          <div className="field__label">
            <span className="row__title" id={labelId}>{label}</span>
            {schema.description && <span className="row__sub">{schema.description}</span>}
          </div>
          <div className="seg" role="group" aria-labelledby={labelId}>
            {([false, true] as const).map((option) => (
              <button
                type="button"
                key={String(option)}
                className={`seg__b ${val === option ? "seg__b--on" : ""}`}
                aria-pressed={val === option}
                disabled={save.isPending}
                onClick={() => val !== option && setField(key, option)}
              >
                {option ? "On" : "Off"}
              </button>
            ))}
          </div>
        </div>
      );
    }

    if (schema.secure) {
      const isSet = isSecureMarker(current) ? current.isSet : false;
      const markedClear = dirty[key] === null;
      const typed = typeof dirty[key] === "string" ? dirty[key] : "";
      return (
        <div className="field field--stack plugin__field" key={key}>
          <div className="plugin__field-head">
            <label className="row__title" htmlFor={id}>{label}</label>
            <span className={`tag ${markedClear ? "tag--quiet" : isSet ? "marked" : "tag--quiet"}`}>
              {markedClear ? "Will clear" : isSet ? "Saved" : "Not set"}
            </span>
          </div>
          {schema.description && <span className="row__sub">{schema.description}</span>}
          <div className="plugin__secret-row">
            <input
              id={id}
              className="field__in field__in--full"
              type="password"
              value={typed}
              disabled={save.isPending || markedClear}
              placeholder={isSet ? "Saved — enter a new value to replace" : "Enter value"}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => {
                const next = event.currentTarget.value;
                if (!next) unsetField(key);
                else setField(key, next);
              }}
            />
            {isSet && (
              <button
                type="button"
                className="btn btn--quiet btn--compact"
                disabled={save.isPending}
                onClick={() => (markedClear ? unsetField(key) : setField(key, null))}
              >
                {markedClear ? "Keep" : "Clear"}
              </button>
            )}
          </div>
        </div>
      );
    }

    if (schema.type === "enum" && schema.values?.length) {
      const val =
        key in dirty
          ? String(dirty[key] ?? "")
          : typeof current === "string"
            ? current
            : typeof schema.default === "string"
              ? schema.default
              : schema.values[0];
      return (
        <div className="field field--text" key={key}>
          <div className="field__label">
            <label className="row__title" htmlFor={id}>{label}</label>
            {schema.description && <span className="row__sub">{schema.description}</span>}
          </div>
          <select
            id={id}
            className="field__in field__in--text"
            value={val}
            disabled={save.isPending}
            onChange={(event) => setField(key, event.currentTarget.value)}
          >
            {schema.values.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>
      );
    }

    if (schema.type === "number") {
      const baseValue =
        typeof current === "number"
          ? String(current)
          : typeof schema.default === "number"
            ? String(schema.default)
            : "";
      const val = key in dirty ? String(dirty[key] ?? "") : baseValue;
      return (
        <div className="field" key={key}>
          <div className="field__label">
            <label className="row__title" htmlFor={id}>{label}</label>
            {schema.description && <span className="row__sub">{schema.description}</span>}
          </div>
          <input
            id={id}
            className="field__in num"
            type="number"
            inputMode="decimal"
            step="any"
            value={val}
            disabled={save.isPending}
            placeholder={typeof schema.default === "number" ? String(schema.default) : undefined}
            onChange={(event) => setField(key, event.currentTarget.value)}
          />
        </div>
      );
    }

    const baseValue =
      typeof current === "string"
        ? current
        : typeof schema.default === "string"
          ? schema.default
          : "";
    const val = key in dirty ? String(dirty[key] ?? "") : baseValue;
    return (
      <div className="field field--stack plugin__field" key={key}>
        <div className="field__label">
          <label className="row__title" htmlFor={id}>{label}</label>
          {schema.description && <span className="row__sub">{schema.description}</span>}
        </div>
        <input
          id={id}
          className="field__in field__in--full"
          type="text"
          value={val}
          disabled={save.isPending}
          placeholder={typeof schema.default === "string" ? schema.default : undefined}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          onChange={(event) => setField(key, event.currentTarget.value)}
        />
      </div>
    );
  };

  return (
    <div className="plugin__body">
      <div className="plugin__meta">
        <span className="row__sub num">{plugin.id}</span>
        {plugin.author && <span className="row__sub">by {plugin.author}</span>}
        {source && <span className="row__sub num">{source}</span>}
      </div>

      {permissions.length > 0 && (
        <div className="plugin__perms" aria-label="Permissions">
          {permissions.map((perm) => (
            <span className="tag tag--quiet" key={perm}>
              {perm}
            </span>
          ))}
        </div>
      )}

      {plugin.pendingUpdate && (
        <p className="row__sub">
          Update {plugin.pendingUpdate.version ? `v${plugin.pendingUpdate.version} ` : ""}waiting for permission
          approval in Decaid settings.
        </p>
      )}

      {plugin.source?.lastError && (
        <p className="err" role="alert">
          Last update check: {plugin.source.lastError}
        </p>
      )}

      {hasSettings && (
        settings.isLoading ? (
          <p className="row__sub">Loading settings…</p>
        ) : settings.isError ? (
          <p className="err" role="alert">Could not load settings for this plugin.</p>
        ) : (
          <form className="plugin__form" onSubmit={submit}>
            {entries.map(([key, schema]) => renderControl(key, schema))}
            <div className="actions">
              {savedNotice && <span className="row__sub" role="status">Saved</span>}
              <button
                type="submit"
                className="btn btn--compact actions__end"
                disabled={!dirtyKeys.length || save.isPending}
              >
                {save.isPending ? "Saving…" : "Save settings"}
              </button>
            </div>
            {validationError && <p className="err" role="alert">{validationError}</p>}
            {save.isError && <p className="err" role="alert">{save.error.message}</p>}
          </form>
        )
      )}
    </div>
  );
}

export function PluginSettings() {
  const plugins = usePlugins();
  const toggle = useTogglePlugin();
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const list = [...(plugins.data ?? [])].sort((a, b) =>
    (a.name || a.id).localeCompare(b.name || b.id, undefined, { sensitivity: "base" }),
  );

  return (
    <section className="group">
      <div className="group__h">
        <h2 className="lbl">Plugins</h2>
        <button
          type="button"
          className="btn btn--quiet btn--compact"
          disabled={plugins.isFetching}
          onClick={() => void plugins.refetch()}
        >
          {plugins.isFetching && !plugins.isLoading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {plugins.isLoading && <p className="row__sub section__empty">Loading plugins…</p>}
      {plugins.isError && <p className="err" role="alert">Could not load plugins from Decaid.</p>}
      {toggle.isError && <p className="err" role="alert">{toggle.error.message}</p>}
      {plugins.isSuccess && !list.length && (
        <p className="row__sub section__empty">No plugins installed.</p>
      )}

      {list.map((plugin) => {
        const loaded = Boolean(plugin.loaded);
        const open = expandedId === plugin.id;
        const hasSettings = Object.keys(plugin.settings ?? {}).length > 0;
        const source = pluginSourceLabel(plugin.source);
        const meta = [
          plugin.version ? `v${plugin.version}` : null,
          source,
        ]
          .filter(Boolean)
          .join(" · ");
        const togglingThis = toggle.isPending && toggle.variables?.id === plugin.id;

        return (
          <div className="plugin" key={plugin.id}>
            <div className="field plugin__row">
              <div className="field__label">
                <div className="plugin__title">
                  <span className="row__title truncate">{plugin.name || plugin.id}</span>
                  <span className={`tag ${loaded ? "marked" : "tag--quiet"}`}>
                    {loaded ? "Loaded" : "Off"}
                  </span>
                  {plugin.pendingUpdate && <span className="tag tag--quiet">Update</span>}
                </div>
                {plugin.description && <span className="row__sub">{plugin.description}</span>}
                {meta && <span className="row__sub num">{meta}</span>}
              </div>

              <div className="toolbar__acts">
                <button
                  type="button"
                  className="btn btn--quiet btn--compact"
                  aria-label={`${loaded ? "Disable" : "Enable"} ${plugin.name || plugin.id}`}
                  disabled={toggle.isPending}
                  onClick={() => toggle.mutate({ id: plugin.id, enable: !loaded })}
                >
                  {togglingThis ? "Saving…" : loaded ? "Disable" : "Enable"}
                </button>
                <button
                  type="button"
                  className="btn btn--quiet btn--compact"
                  aria-expanded={open}
                  aria-label={`${open ? "Hide" : hasSettings ? "Settings for" : "Details for"} ${plugin.name || plugin.id}`}
                  onClick={() => setExpandedId(open ? null : plugin.id)}
                >
                  {open ? "Hide" : hasSettings ? "Settings" : "Details"}
                </button>
              </div>
            </div>

            {open && <PluginDetailPanel key={plugin.id} plugin={plugin} />}
          </div>
        );
      })}

      <p className="row__sub section__hint">
        Install or remove plugins in{" "}
        <a
          className="update-link"
          href={restUrl("/plugins/settings.reaplugin/ui?backName=Cubby")}
        >
          Decaid settings
        </a>
        .
      </p>
    </section>
  );
}
