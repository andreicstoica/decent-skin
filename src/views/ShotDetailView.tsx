import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import "./RateShotView.css";
import "./ShotDetailView.css";
import { useQueryClient } from "@tanstack/react-query";
import { graphProfile } from "../components/shotGraph";
import { stopLabel, useAnnotate, useSetShotGrind, useShot, useReassignShotBean, type Annotations } from "../api/useShots";
import { shouldSaveGrind } from "../api/shotGrind";
import { grindStatusText } from "../api/shotVisualizer";
import { useBeans } from "../api/useBeans";
import { ENJOYMENT, TASTE, fromDecaidEnjoyment, toDecaidEnjoyment } from "../api/tasteVocab";
import { buildAnnotationsPayload, isAnnotationsDirty, otherTasteExtras, readTasteSelection, ratingEditorKey, toggleTaste } from "../api/shotAnnotations";
import { BackButton } from "../components/ui/BackButton";
import { ChevronDownIcon, DotsIcon } from "../components/ui/icons";
import { ShotChart } from "../components/ui/ShotChart";
import type { TracePoint } from "../api/useShotTrace";
import { EXTRACTING } from "../api/types";

type Shot = NonNullable<ReturnType<typeof useShot>["data"]>;

function toTrace(measurements: Shot["measurements"]): TracePoint[] {
  if (!measurements?.length) return [];
  const available = measurements.filter((m) => Number.isFinite(Date.parse(m.machine?.timestamp ?? "")));
  const extracting = available.filter((m) => EXTRACTING.has(m.machine?.state?.substate ?? ""));
  const samples = extracting.length > 1 ? extracting : available;
  const t0 = Date.parse(samples[0]?.machine?.timestamp ?? "");
  return samples.flatMap(({ machine, scale }) => {
    if (!machine) return [];
    return [
      {
        t: (Date.parse(machine.timestamp) - t0) / 1000,
        pressure: machine.pressure,
        flow: machine.flow,
        weightFlow: scale?.weightFlow,
        targetPressure: machine.targetPressure,
        targetFlow: machine.targetFlow,
        profileFrame: machine.profileFrame,
      },
    ];
  });
}

function Fact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="fact">
      <span className="lbl">{label}</span>
      <span className="fact__v num">{value}</span>
    </div>
  );
}

function GrindFact({ model, setting, save }: { model?: string; setting?: string; save: ReturnType<typeof useSetShotGrind> }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(setting ?? "");
  const input = useRef<HTMLInputElement>(null);
  const skipCommit = useRef(false);
  const fieldId = useId();
  useLayoutEffect(() => {
    if (!editing) return;
    input.current?.focus();
    input.current?.select();
  }, [editing]);

  const current = setting?.trim() ?? "";
  const commit = () => {
    if (skipCommit.current) {
      skipCommit.current = false;
      return;
    }
    setEditing(false);
    const next = draft.trim();
    const syncFailed = save.isSuccess && save.data.sync.kind === "failed";
    if (!shouldSaveGrind(next, current, syncFailed)) return;
    save.mutate(next);
  };
  const cancel = () => {
    skipCommit.current = true;
    setDraft(current);
    setEditing(false);
  };
  return editing ? (
        <div className="fact">
          <label className="lbl" htmlFor={fieldId}>{model || "Grind"}</label>
          <input
            ref={input}
            id={fieldId}
            className="fact__in num"
            value={draft}
            maxLength={32}
            enterKeyHint="done"
            autoComplete="off"
            aria-label="Grind setting"
            disabled={save.isPending}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                e.currentTarget.blur();
              } else if (e.key === "Escape") {
                cancel();
              }
            }}
          />
        </div>
      ) : (
        <button
          type="button"
          className="fact fact--tap"
          onClick={() => {
            setDraft(current);
            setEditing(true);
          }}
          disabled={save.isPending}
          aria-label={current ? `Edit grind, currently ${current}` : "Edit grind"}
        >
          <span className="lbl">{model || "Grind"}</span>
          <span className="fact__v num">{current || "—"}</span>
        </button>
      );
}

const MEASURES = [
  ["actualDoseWeight", "Dose in", "g"],
  ["actualYield", "Yield out", "g"],
  ["drinkTds", "TDS", "%"],
  ["drinkEy", "Extraction yield", "%"],
] as const;

export function ShotDetailView({ id, onBack }: { id: string; onBack: () => void }) {
  const { data: shot, isError, isLoading, refetch } = useShot(id);

  if (!shot) return <div className="panel"><div className="sheet detail">
    <AllShotsButton onBack={onBack} />
    <p role={isError ? "alert" : "status"}>{isLoading ? "Loading shot…" : "Could not load this shot."}</p>
    {isError && <button type="button" className="btn" onClick={() => void refetch()}>Try again</button>}
  </div></div>;

  // A fresh editor per saved state: the draft starts from what Decaid holds and
  // resets after a save lands. The panel stays outside the key so the scroll
  // position survives the save.
  return <ShotDetailBody shot={shot} onBack={onBack} />;
}

function ShotDetailBody({ shot, onBack }: { shot: Shot; onBack: () => void }) {
  const grind = useSetShotGrind(shot.id);
  return (
    <div className="panel">
      <ShotEditor key={ratingEditorKey(shot.id, shot.annotations)} shot={shot} onBack={onBack} grind={grind} />
    </div>
  );
}

function AllShotsButton({ onBack }: { onBack: () => void }) {
  return <BackButton onClick={onBack}>All Shots</BackButton>;
}

function ShotEditor({ shot, onBack, grind }: { shot: Shot; onBack: () => void; grind: ReturnType<typeof useSetShotGrind> }) {
  const annotate = useAnnotate(shot.id);
  const { data: beans } = useBeans();
  const client = useQueryClient();
  const draftKey = ["shot-draft", ratingEditorKey(shot.id, shot.annotations)];
  const [draft, setDraft] = useState<Annotations>(() => client.getQueryData<Annotations>(draftKey) ?? shot.annotations ?? {});
  const ratingButton = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState<(typeof MEASURES)[number][0]>();
  const originalValue = useRef<number | null | undefined>(undefined);
  const clearDraft = () => client.removeQueries({ queryKey: draftKey, exact: true });
  const uid = useId();

  const ctx = shot.workflow?.context;
  const batchId = ctx?.beanBatchId;
  const liveBean = useMemo(() => {
    if (!batchId || !beans) return undefined;
    return beans.find(({ batches }) => batches.some((b) => b.id === batchId))?.bean;
  }, [batchId, beans]);
  const coffeeName = liveBean?.name ?? ctx?.coffeeName;
  const coffeeRoaster = liveBean?.roaster ?? ctx?.coffeeRoaster;
  const trace = useMemo(() => toTrace(shot.measurements), [shot.measurements]);
  const [ratingModalOpen, setRatingModalOpen] = useState(false);
  const [beanEditing, setBeanEditing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!ratingModalOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setRatingModalOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [ratingModalOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuBtnRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);
  const selected = readTasteSelection(draft.extras);
  const taste = [
    ...TASTE.filter(({ key }) => selected[key]).map(({ key, label }) => ({ key, label, value: selected[key] })),
    ...otherTasteExtras(shot.annotations?.extras),
  ];
  const dirty = isAnnotationsDirty(draft, shot.annotations);
  const set = (patch: Annotations) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    // Back and tab switches unmount the editor. Keep the draft separate from saved shots.
    if (!isAnnotationsDirty(next, shot.annotations)) clearDraft();
    else client.setQueryData(draftKey, next);
  };
  const dose = draft.actualDoseWeight;
  const out = draft.actualYield;
  const elapsed = trace.at(-1)?.t;
  const num = (v?: number | null) => (v === undefined || v === null || Number.isNaN(v) ? "" : String(v));
  const stars = fromDecaidEnjoyment(draft.enjoyment);

  return (
    <div className="sheet detail">
      <header className="detail__head">
        <AllShotsButton onBack={onBack} />
        <time className="row__sub num" dateTime={shot.timestamp}>
          {new Date(shot.timestamp).toLocaleString(undefined, {
            dateStyle: "medium",
            timeStyle: "short",
          })}
        </time>
        <div className="detail__menu" ref={menuRef}>
          <button
            ref={menuBtnRef}
            type="button"
            className="detail__menu-btn"
            aria-label="More actions"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((was) => !was)}
          >
            <span className="detail__menu-well" aria-hidden="true">
              <DotsIcon />
            </span>
          </button>
          <div
            className={`detail__menu-pop ${menuOpen ? "detail__menu-pop--open" : ""}`}
            role="menu"
            aria-hidden={!menuOpen}
          >
            <button
              type="button"
              role="menuitem"
              className="detail__menu-item"
              tabIndex={menuOpen ? 0 : -1}
              onClick={() => {
                setRatingModalOpen(true);
                setMenuOpen(false);
              }}
            >
              Edit shot rating
            </button>
            <button
              type="button"
              role="menuitem"
              className="detail__menu-item"
              tabIndex={menuOpen ? 0 : -1}
              onClick={() => {
                setBeanEditing((was) => !was);
                setMenuOpen(false);
              }}
            >
              {beanEditing ? "Close bean editor" : "Change bean"}
            </button>
          </div>
        </div>
      </header>
      <div className="detail__result">
        <div className="detail__coffee">
          <h2 className="detail__h">{coffeeName ?? "Unlabelled shot"}</h2>
          {coffeeRoaster && <span className="lbl">{coffeeRoaster}</span>}
        </div>
        <Fact label="Dose in" value={dose != null ? <>{dose.toFixed(1)}<span className="unit"> g</span></> : "—"} />
        <Fact label="Yield out" value={out != null ? <>{out.toFixed(1)}<span className="unit"> g</span></> : "—"} />
        <Fact label="Time" value={elapsed && elapsed > 0 ? <>{elapsed.toFixed(1)}<span className="unit"> s</span></> : "—"} />
        <Fact label="Ratio" value={dose && dose > 0 && out != null ? <>1<span className="ratio__sep">:</span>{(out / dose).toFixed(2)}</> : "—"} />
      </div>
      <div className="facts">
        <Fact label="Profile" value={shot.workflow?.profile?.title ?? "—"} />
        <GrindFact model={ctx?.grinderModel} setting={ctx?.grinderSetting} save={grind} />
        <Fact
          label="Target"
          value={
            ctx?.targetDoseWeight && ctx?.targetYield
              ? `${ctx.targetDoseWeight.toFixed(1)} → ${ctx.targetYield.toFixed(0)} g`
              : "—"
          }
        />
        {shot.stopReason && <Fact label="Ended" value={stopLabel(shot.stopReason)!} />}
      </div>
      {grind.isPending && <p className="detail__grind-status" role="status">Saving grind…</p>}
      {grind.isSuccess && (
        <p className="detail__grind-status" role={grind.data.sync.kind === "failed" ? "alert" : "status"}>
          {grindStatusText(grind.data.sync)}
        </p>
      )}
      {grind.isError && <p className="err detail__grind-status" role="alert">{grind.error.message}</p>}

      {trace.length > 1 && (
        <>
          <div className="detail__channels lbl">
            <span className="key"><i className="key__sw key__sw--pressure" />Pressure (bar)</span>
            <span className="key"><i className="key__sw key__sw--flow" />Flow (mL/s)</span>
            {trace.some((p) => p.weightFlow != null) && <span className="key"><i className="key__sw key__sw--weight" />Weight flow (g/s)</span>}
          </div>
          <div className="detail__chart">
            <ShotChart trace={trace} profile={graphProfile(shot.workflow?.profile)} label="Shot trace" showLegend />
          </div>
        </>
      )}

      <div className="detail__rating">
        <section className="detail__measures-row" aria-labelledby={`${uid}-measurements`}>
          <h3 className="detail__section detail__measures-h" id={`${uid}-measurements`}>Measurements</h3>
          <div className="detail__measurements detail__measurements--line">
            {MEASURES.map(([key, label, unit]) => (
              <div className="measure" key={key}>
                <span className="lbl">{label}</span>
                {editing === key ? (
                  <input
                    autoFocus
                    className="fact__in num"
                    aria-label={`${label} ${unit}`}
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={num(draft[key])}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => set({ [key]: e.currentTarget.value === "" ? null : e.currentTarget.valueAsNumber })}
                    onBlur={() => setEditing(undefined)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") set({ [key]: originalValue.current });
                      if (e.key === "Escape" || e.key === "Enter") e.currentTarget.blur();
                    }}
                  />
                ) : (
                  <button type="button" className="measure__value num" aria-label={`Edit ${label} ${unit}, ${num(draft[key]) || "unset"}`}
                    onClick={() => { originalValue.current = draft[key]; setEditing(key); }}>
                    {num(draft[key]) || "—"} <span className="measure__unit">{unit}</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby={`${uid}-rating`}>
          <div className="detail__section-bar">
            <h3 className="detail__section" id={`${uid}-rating`}>
              Rating <button type="button" ref={ratingButton} className="detail__score num" aria-haspopup="dialog" aria-expanded={ratingModalOpen}
                onClick={() => setRatingModalOpen(true)}>{stars == null ? "Rate shot" : `${stars} / 10`}</button>
            </h3>
          </div>
          {taste.length > 0 && (
            <dl className="taste" aria-label="Taste">
              {taste.map((t) => (
                <div className="taste__i" key={t.key}>
                  <dt className="lbl">{t.label}</dt>
                  <dd>{t.value}</dd>
                </div>
              ))}
            </dl>
          )}
          <div className="field field--stack">
            <div className="field__label">
              <label className="row__title" htmlFor={`${uid}-notes`}>Notes</label>
            </div>
            <textarea
              id={`${uid}-notes`}
              className="notes"
              rows={2}
              value={draft.espressoNotes ?? ""}
              placeholder="What did it taste like?"
              onChange={(e) => set({ espressoNotes: e.target.value || null })}
            />
          </div>
        </section>

        <ShotBeanEditor
          shot={shot}
          editing={beanEditing}
          onClose={() => setBeanEditing(false)}
          ratingActions={dirty && <>
          <button
            type="button"
            className="btn"
            onClick={() => annotate.mutate(buildAnnotationsPayload(draft, shot.annotations), { onSuccess: clearDraft })}
            disabled={annotate.isPending}
          >
            {annotate.isPending ? "Saving…" : "Save rating"}
          </button>
          {/* Discard undoes the draft. It is not the idle state of Save, so it stays its own button. */}
          <button type="button" className="btn btn--quiet" onClick={() => { clearDraft(); setDraft(shot.annotations ?? {}); }}>
            Discard
          </button>
        </>} />
        {annotate.isError && (
          <p className="err" role="alert">Could not save. Check that Decaid is reachable.</p>
        )}
      </div>

      {ratingModalOpen && (
        <div
          className="scrim"
          onClick={(event) => {
            if (event.target === event.currentTarget) setRatingModalOpen(false);
          }}
        >
          <div className="modal detail-rate-modal" role="dialog" aria-modal="true" aria-labelledby={`${uid}-rate-modal-h`}>
            <header className="detail-modal__head">
              <div>
                <h2 className="modal__h" id={`${uid}-rate-modal-h`}>Edit shot rating</h2>
                <span className="row__sub">
                  {[coffeeName, ctx?.grinderSetting && `grind ${ctx.grinderSetting}`].filter(Boolean).join(" • ")}
                </span>
              </div>
              <button type="button" className="modal__close" aria-label="Close" onClick={() => setRatingModalOpen(false)}>×</button>
            </header>

            <div className="detail-rate-modal__body">
              <div className="rate-sheet__left">
                <h3 className="rate-sheet__section">Extraction</h3>
                {TASTE.filter((group) => group.section === "extraction").map(({ key, label, options }) => (
                  <div className="rate-sheet__group" key={key}>
                    <span className="rate-sheet__label">{label}</span>
                    <div className="rate-sheet__seg" role="group" aria-label={label}>
                      {options.map((option) => (
                        <button
                          key={option}
                          type="button"
                          className="rate-sheet__seg-btn"
                          aria-pressed={selected[key] === option}
                          onClick={() => set({ extras: toggleTaste(draft, shot.annotations, key, option).extras })}
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}

                <h3 className="rate-sheet__section">Taste</h3>
                <div className="rate-sheet__taste-grid">
                  {TASTE.filter((group) => group.section === "taste").map(({ key, label, options }) => (
                    <div className="rate-sheet__group" key={key}>
                      <span className="rate-sheet__label">{label}</span>
                      <div className="rate-sheet__seg" role="group" aria-label={label}>
                        {options.map((option) => (
                          <button
                            key={option}
                            type="button"
                            className="rate-sheet__seg-btn"
                            aria-pressed={selected[key] === option}
                            onClick={() => set({ extras: toggleTaste(draft, shot.annotations, key, option).extras })}
                          >
                            {option}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rate-sheet__right">
                <div className="rate-sheet__group">
                  <span className="rate-sheet__label">Enjoyment</span>
                  <div className="rate-sheet__scores" role="group" aria-label="Enjoyment">
                    {ENJOYMENT.map((n) => (
                      <button
                        type="button"
                        key={n}
                        className={`rate-sheet__score num ${n === 0 ? "rate-sheet__score--zero" : ""}`}
                        aria-pressed={stars === n}
                        onClick={() => set({ enjoyment: stars === n ? null : toDecaidEnjoyment(n) })}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rate-sheet__group rate-sheet__notes">
                  <label className="rate-sheet__label" htmlFor={`${uid}-modal-notes`}>Notes</label>
                  <textarea
                    id={`${uid}-modal-notes`}
                    className="rate-sheet__textarea"
                    placeholder="What did it taste like?"
                    value={draft.espressoNotes ?? ""}
                    onChange={(e) => set({ espressoNotes: e.target.value || null })}
                  />
                </div>
              </div>
            </div>

            <footer className="actions detail-rate-modal__foot">
              {dirty && (
                <button
                  type="button"
                  className="btn btn--quiet"
                  onClick={() => {
                    clearDraft();
                    setDraft(shot.annotations ?? {});
                  }}
                >
                  Discard
                </button>
              )}
              <button
                type="button"
                className="btn"
                onClick={() => {
                  if (!dirty) {
                    setRatingModalOpen(false);
                    return;
                  }
                  annotate.mutate(buildAnnotationsPayload(draft, shot.annotations), {
                    onSuccess: () => {
                      clearDraft();
                      setRatingModalOpen(false);
                    },
                  });
                }}
                disabled={annotate.isPending}
              >
                {dirty ? (annotate.isPending ? "Saving…" : "Save rating") : "Done"}
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}

/** Separate draft from the rating editor, so changing coffee never saves or
 * discards an unfinished rating. No active brew workflow or bag stock changes. */
function ShotBeanEditor({
  shot,
  editing,
  onClose,
  ratingActions,
}: {
  shot: Shot;
  editing: boolean;
  onClose: () => void;
  ratingActions: ReactNode;
}) {
  const { data: beans, isLoading, isError, refetch } = useBeans();
  const save = useReassignShotBean(shot.id);
  const currentBean = beans?.find(({ batches: bs }) => bs.some(b => b.id === shot.workflow?.context?.beanBatchId));
  const [draftBeanId, setDraftBeanId] = useState<string | null>(null);
  const [draftBatchId, setDraftBatchId] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const uid = useId();
  const beanId = draftBeanId ?? currentBean?.bean.id ?? "";
  const batchId = draftBatchId ?? (currentBean ? shot.workflow?.context?.beanBatchId ?? "" : "");
  const selected = beans?.find(({ bean }) => bean.id === beanId);
  const batches = selected?.batches ?? [];
  const editor = useRef<HTMLElement>(null);

  const close = () => {
    setDraftBeanId(null);
    setDraftBatchId(null);
    save.reset();
    onClose();
  };

  useEffect(() => {
    if (!editing) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  });

  useLayoutEffect(() => {
    if (editing) {
      editor.current?.focus({ preventScroll: true });
    }
  }, [editing]);
  return <>
    {ratingActions && (
      <div className="actions detail__footer">
        {ratingActions}
      </div>
    )}
    {saved && <p role="status" className="detail__bean-status">Bean updated in shot history.</p>}
    {editing && (
      <div
        className="scrim"
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
      >
        <section
          ref={editor}
          tabIndex={-1}
          id={`${uid}-editor`}
          className="modal detail-bean-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby={`${uid}-heading`}
        >
          <header className="detail-modal__head">
            <div>
              <h2 className="modal__h" id={`${uid}-heading`}>Correct this shot’s bean</h2>
              <p className="row__sub">Pick the coffee actually used. Changes only this saved shot.</p>
            </div>
            <button type="button" className="modal__close" aria-label="Close" onClick={close}>×</button>
          </header>
          {isLoading && <p role="status">Loading beans…</p>}
          {isError && <p role="alert">Could not load beans. <button type="button" className="btn" onClick={() => void refetch()}>Retry</button></p>}
          {!isLoading && !isError && !beans?.length && <p>Add a bean in Beans first, then return here.</p>}
          <div className="field">
            <label htmlFor={`${uid}-bean`}>Bean</label>
            <span className="select-wrap">
              <select id={`${uid}-bean`} className="field__in" value={beanId} disabled={save.isPending || isLoading || isError} onChange={e => {
                setDraftBeanId(e.target.value);
                const next = beans?.find(({ bean }) => bean.id === e.target.value);
                const only = next?.batches.length === 1 ? next.batches[0] : undefined;
                setDraftBatchId(only?.id ?? "");
                setSaved(false);
                save.reset();
              }}>
                <option value="">Choose a bean…</option>
                {beans?.map(({ bean }) => <option key={bean.id} value={bean.id}>{bean.roaster} • {bean.name}</option>)}
              </select>
              <span className="select-wrap__icon" aria-hidden="true">
                <ChevronDownIcon />
              </span>
            </span>
          </div>
          {selected && <div className="field">
            <label htmlFor={`${uid}-batch`}>Bag / roast</label>
            <span className="select-wrap">
              <select id={`${uid}-batch`} className="field__in" value={batchId} disabled={save.isPending || selected.batchesUnavailable} onChange={e => { setDraftBatchId(e.target.value); setSaved(false); }}>
                <option value="">No specific bag</option>
                {batches.map((batch, index) => <option key={batch.id} value={batch.id}>
                  Bag {index + 1}{batch.roastDate ? ` • roasted ${batch.roastDate.slice(0, 10)}` : " • roast date unknown"}
                </option>)}
              </select>
              <span className="select-wrap__icon" aria-hidden="true">
                <ChevronDownIcon />
              </span>
            </span>
          </div>}
          {selected?.batchesUnavailable && <p className="err" role="alert">Bag data is unavailable. Retry loading beans before saving. <button type="button" className="btn" onClick={() => void refetch()}>Retry</button></p>}
          <div className="actions detail-rate-modal__foot">
            <button type="button" className="btn btn--quiet" disabled={save.isPending} onClick={close}>Cancel</button>
            <button type="button" className="btn" disabled={!selected || selected.batchesUnavailable || save.isPending} onClick={() => {
              if (!selected) return;
              save.mutate({ beanBatchId: batchId || null, coffeeName: selected.bean.name, coffeeRoaster: selected.bean.roaster }, {
                onSuccess: () => { close(); setSaved(true); },
              });
            }}>{save.isPending ? "Saving bean…" : "Save bean"}</button>
          </div>
          {save.isError && <p className="err" role="alert">{save.error.message}</p>}
        </section>
      </div>
    )}
  </>;
}
