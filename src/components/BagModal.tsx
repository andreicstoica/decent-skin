import { useEffect, useId, useReducer, useRef, useState, type InputHTMLAttributes } from "react";
import { buildArchiveBag, useArchiveActions, useArchiveReady, type ArchiveBag } from "../api/bagArchive";
import { findMatchingBean, hasDossierContent, mergeBagExtras, parseAltitudeInput } from "../api/bagDossier";
import {
  applyBagResult,
  bagFormReducer,
  buildBagDossier,
  buildBatchInput,
  buildLookupQuery,
  clearBagDraft,
  initBagFormState,
  mergeReadWarnings,
  today,
  writeBagDraft,
  type BagFormValues,
} from "../api/bagForm";
import {
  lookupBagOnline,
  readBagPhotos,
  useBagLookupStatus,
} from "../api/bagLookup";
import {
  INITIAL_BAG_SCAN_STATE,
  isBagScanBusy,
  reduceBagScan,
  type BagSaveStage,
} from "../api/bagScanMachine";
import { prepareBagPhoto, type PreparedPhoto } from "../api/imagePrep";
import {
  useAddBean,
  useAddBatch,
  useArchiveBean,
  useSelectBean,
  useUpdateBatch,
  useUpdateBean,
  type Bean,
  type BeanBatchRecord,
  type BeanWithBatches,
} from "../api/useBeans";
import { useUpdateWorkflow } from "../api/useWorkflow";
import { BagArchiveStep } from "./BagArchiveStep";
import { BagContextSection } from "./BagContextSection";
import { BagScanPanel } from "./BagScanPanel";

interface BagModalProps {
  /** Omit to create a new bag; pass to edit an existing bean & its active batch. */
  bean?: Bean;
  batch?: BeanBatchRecord;
  loaded?: boolean;
  existingBeans?: BeanWithBatches[];
  onClose: () => void;
}

const MAX_PHOTOS = 2;

interface BagFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  span?: boolean;
  half?: boolean;
  num?: boolean;
}

function BagField({ id, label, span = false, half = false, num = false, className = "", ...props }: BagFieldProps) {
  return (
    <div className={`bagform__cell ${span ? "bagform__cell--span" : ""} ${half ? "bagform__cell--half" : ""}`.trim()}>
      <label className="lbl" htmlFor={id}>{label}</label>
      <input
        id={id}
        className={`field__in field__in--full ${num ? "num" : ""} ${className}`.trim()}
        {...props}
      />
    </div>
  );
}

export function BagModal({ bean, batch, loaded = false, existingBeans, onClose }: BagModalProps) {
  const isEdit = Boolean(bean);
  const titleId = useId();
  const box = useRef<HTMLFormElement>(null);
  const closeRef = useRef(onClose);
  const requestSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const [formState, dispatch] = useReducer(bagFormReducer, { bean, batch }, initBagFormState);
  const formStateRef = useRef(formState);
  useEffect(() => {
    formStateRef.current = formState;
  });

  const { values, dossierMeta } = formState;
  const currentDossier = buildBagDossier(formState);

  const addBean = useAddBean();
  const updateBean = useUpdateBean();
  const updateBatch = useUpdateBatch();
  const addBatch = useAddBatch();
  const selectBean = useSelectBean();
  const archiveBean = useArchiveBean();
  const updateWorkflow = useUpdateWorkflow();
  const isDecaidTablet = typeof window !== "undefined" && Boolean(window.__DECENT_HOST__);
  const lookupStatus = useBagLookupStatus(!isEdit && !isDecaidTablet);
  const archiveReady = useArchiveReady(!isEdit && !isDecaidTablet).data ?? false;

  const [photos, setPhotos] = useState<PreparedPhoto[]>([]);
  const photosRef = useRef(photos);
  useEffect(() => {
    photosRef.current = photos;
  });
  const [scanState, dispatchScan] = useReducer(reduceBagScan, INITIAL_BAG_SCAN_STATE);
  const [contextOpen, setContextOpen] = useState(() => hasDossierContent(currentDossier));
  const [armedArchive, setArmedArchive] = useState(false);
  const [saveStage, setSaveStage] = useState<BagSaveStage>({ kind: "unsaved" });
  const [archiveBag, setArchiveBag] = useState<ArchiveBag | null>(null);
  const archiveActions = useArchiveActions();
  const savedBag = saveStage.kind === "bag-saved" ? saveStage : null;
  const savedBean =
    !isEdit && saveStage.kind === "bean-saved"
      ? saveStage.bean
      : !isEdit && saveStage.kind === "bag-saved"
        ? saveStage.bean
        : undefined;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      abortRef.current?.abort();
      document.removeEventListener("keydown", onKey);
      opener?.focus();
    };
  }, []);

  useEffect(() => {
    if (isEdit || savedBag) return;
    const dossier = buildBagDossier(formState);
    if (
      formState.touched.size === 0 &&
      Object.keys(formState.fieldSources).length === 0 &&
      !dossier
    ) {
      return;
    }
    writeBagDraft({
      values: formState.values,
      touched: [...formState.touched],
      fieldSources: formState.fieldSources,
      dossier,
    });
  }, [isEdit, savedBag, formState]);

  useEffect(() => {
    if (!armedArchive) return;
    const t = setTimeout(() => setArmedArchive(false), 4000);
    return () => clearTimeout(t);
  }, [armedArchive]);

  const ready = Boolean(values.roaster.trim() && values.name.trim());
  const pending =
    addBean.isPending ||
    updateBean.isPending ||
    updateBatch.isPending ||
    addBatch.isPending ||
    selectBean.isPending ||
    updateWorkflow.isPending ||
    archiveBean.isPending ||
    archiveActions.pending;
  const failed =
    addBean.isError ||
    updateBean.isError ||
    updateBatch.isError ||
    addBatch.isError ||
    updateWorkflow.isError ||
    archiveBean.isError;
  const scanBusy = isBagScanBusy(scanState);

  const cancelInflightScan = () => {
    requestSeqRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
  };

  const requestClose = () => {
    if (pending) return;
    cancelInflightScan();
    if (!isEdit) clearBagDraft();
    onClose();
  };
  useEffect(() => {
    closeRef.current = requestClose;
  });

  const edit = <K extends keyof BagFormValues>(field: K, value: BagFormValues[K]) => {
    dispatch({ type: "edit", field, value });
  };

  const handleAddPhotos = async (files: File[]) => {
    if (!files.length || pending || savedBag || savedBean) return;
    const available = MAX_PHOTOS - photosRef.current.length;
    if (available <= 0) return;

    const picked = files.slice(0, available);
    const overflowMsg =
      files.length > available
        ? available === MAX_PHOTOS
          ? "Using the first 2 photos."
          : "Up to 2 photos — kept the first one."
        : null;

    cancelInflightScan();
    const seq = requestSeqRef.current;
    dispatchScan({
      type: "start-prepare",
      progress: { done: 0, total: picked.length },
      photoNotice: overflowMsg,
    });

    let firstError: string | null = null;
    for (const [i, file] of picked.entries()) {
      if (seq !== requestSeqRef.current) return;
      dispatchScan({ type: "prepare-progress", progress: { done: i, total: picked.length } });
      try {
        const prepared = await prepareBagPhoto(file);
        if (seq !== requestSeqRef.current) return;
        setPhotos((prev) => (prev.length < MAX_PHOTOS ? [...prev, prepared] : prev));
      } catch (error) {
        if (seq !== requestSeqRef.current) return;
        if (!firstError) {
          firstError = error instanceof Error ? error.message : "Could not prepare photo.";
        }
      }
    }

    if (seq !== requestSeqRef.current) return;
    dispatchScan({ type: "finish-prepare", error: firstError });
  };

  const handleReplacePhoto = async (index: number, file: File | undefined) => {
    if (!file || pending || savedBag || savedBean) return;
    cancelInflightScan();
    const seq = requestSeqRef.current;
    dispatchScan({ type: "start-prepare", progress: null, photoNotice: null });
    try {
      const prepared = await prepareBagPhoto(file);
      if (seq !== requestSeqRef.current) return;
      setPhotos((prev) => prev.map((p, i) => (i === index ? prepared : p)));
      dispatchScan({ type: "finish-prepare" });
    } catch (error) {
      if (seq !== requestSeqRef.current) return;
      dispatchScan({
        type: "finish-prepare",
        error: error instanceof Error ? error.message : "Could not prepare photo.",
      });
    }
  };

  const removePhoto = (index: number) => {
    if (pending || savedBag || savedBean) return;
    cancelInflightScan();
    setPhotos((prev) => prev.filter((_, i) => i !== index));
    dispatchScan({ type: "remove-photo" });
  };

  const runWebLookup = async (
    seq: number,
    controller: AbortController,
    seed: BagFormValues,
    fromBagScan: boolean,
  ) => {
    dispatchScan({ type: "start-search", clearPrevious: !fromBagScan });
    try {
      const { model, lookup } = await lookupBagOnline(buildLookupQuery(seed), controller.signal);
      if (seq !== requestSeqRef.current || controller.signal.aborted) return;

      dispatch({
        type: "apply",
        source: "web",
        incoming: lookup,
        lookupRoaster: seed.roaster,
        model,
        lookedUpAt: new Date().toISOString(),
        roasterRecipe: lookup.roasterRecipe,
        sources: lookup.sources,
      });

      if (lookup.farmStory || lookup.producerNotes || lookup.roasterRecipe || lookup.sources.length) {
        setContextOpen(true);
      }

      dispatchScan({
        type: "search-done",
        conflicts: lookup.conflicts ?? [],
        candidates: lookup.match !== "exact" ? lookup.candidates : [],
        summary:
          lookup.match === "none"
            ? fromBagScan
              ? "No exact roaster page matched — kept details read from the bag."
              : "No exact roaster page matched."
            : lookup.match === "likely"
              ? "Filled from a probable match — double-check the source links."
              : fromBagScan
                ? "Filled from bag & roaster page."
                : "Filled from roaster page.",
      });
    } catch (error) {
      if (seq !== requestSeqRef.current || controller.signal.aborted) return;
      const message = error instanceof Error ? error.message : "Online lookup failed.";
      dispatchScan({
        type: "search-failed",
        error: fromBagScan
          ? `Online search failed (${message}). You can still review and save what was filled from the bag.`
          : message,
      });
    }
  };

  const scanBag = async () => {
    if (!photos.length || scanBusy || pending || savedBag || savedBean) return;

    cancelInflightScan();
    const seq = requestSeqRef.current;
    const controller = new AbortController();
    abortRef.current = controller;

    dispatchScan({ type: "start-read" });

    const currentSnapshot = formStateRef.current;
    const hintParts = [currentSnapshot.values.roaster.trim(), currentSnapshot.values.name.trim()].filter(Boolean);
    const hint = hintParts.length ? hintParts.join(" — ") : undefined;

    try {
      const { model, read } = await readBagPhotos(
        photos.map((p) => ({ mimeType: "image/jpeg", data: p.base64 })),
        hint,
        controller.signal,
      );
      if (seq !== requestSeqRef.current || controller.signal.aborted) return;

      const latest = formStateRef.current;
      const merged = applyBagResult(latest.values, latest.touched, latest.fieldSources, read, "bag");
      dispatch({ type: "apply", source: "bag", incoming: read, model });

      if (read.bagNotes) setContextOpen(true);
      const warnings = mergeReadWarnings(read.warnings ?? [], Boolean(read.roastDate), latest.touched.has("roastDate"));

      if (merged.values.roaster.trim() || merged.values.name.trim()) {
        dispatchScan({ type: "apply-read", warnings });
        await runWebLookup(seq, controller, merged.values, true);
      } else {
        dispatchScan({
          type: "apply-read",
          warnings,
          summary: "Read label. Enter roaster or coffee name to search online.",
        });
      }
    } catch (error) {
      if (seq !== requestSeqRef.current || controller.signal.aborted) return;
      dispatchScan({
        type: "read-failed",
        error: error instanceof Error ? error.message : "Could not read bag photo.",
      });
    }
  };

  const searchWeb = async () => {
    const latest = formStateRef.current.values;
    if ((!latest.roaster.trim() && !latest.name.trim()) || scanBusy || pending || savedBag || savedBean) {
      return;
    }
    cancelInflightScan();
    const seq = requestSeqRef.current;
    const controller = new AbortController();
    abortRef.current = controller;

    await runWebLookup(seq, controller, latest, false);
  };

  const duplicateMatch =
    !isEdit && !savedBean && !savedBag && existingBeans
      ? findMatchingBean(existingBeans, values.roaster, values.name)
      : null;

  const parseWeight = () => {
    const parsedWeight = Number.parseFloat(values.weight);
    return Number.isFinite(parsedWeight) && parsedWeight >= 0 ? parsedWeight : undefined;
  };

  const finishSuccess = (saved?: Bean) => {
    if (!isEdit) clearBagDraft();
    if (saved && photos.length && archiveReady) {
      setArchiveBag(buildArchiveBag(saved.id, values, dossierMeta.roasterCountry));
      box.current?.focus();
      return;
    }
    onClose();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pending || (!ready && !savedBag)) return;
    cancelInflightScan();

    const validWeight = parseWeight();
    const varieties = values.variety.split(",").map((s) => s.trim()).filter(Boolean);
    const altitude = parseAltitudeInput(values.altitude);

    try {
      if (savedBag) {
        await selectBean.mutateAsync(savedBag);
        return finishSuccess(savedBag.bean);
      } else if (!isEdit) {
        const createdBean =
          savedBean ??
          (await addBean.mutateAsync({
            roaster: values.roaster.trim(),
            name: values.name.trim(),
            country: values.country.trim() || undefined,
            region: values.region.trim() || undefined,
            producer: values.producer.trim() || undefined,
            processing: values.processing.trim() || undefined,
            variety: varieties.length ? varieties : undefined,
            altitude: altitude ?? undefined,
            species: values.species.trim() || undefined,
            decaf: values.decaf || undefined,
            decafProcess: values.decaf ? values.decafProcess.trim() || undefined : undefined,
            notes: values.notes.trim() || undefined,
            extras: mergeBagExtras(undefined, currentDossier) ?? undefined,
          }));
        setSaveStage({ kind: "bean-saved", bean: createdBean });
        const createdBatch = await addBatch.mutateAsync({
          beanId: createdBean.id,
          batch: buildBatchInput(values, validWeight),
        });
        const saved = { bean: createdBean, batch: createdBatch };
        setSaveStage({ kind: "bag-saved", ...saved });
        await selectBean.mutateAsync(saved);
        return finishSuccess(createdBean);
      } else if (bean) {
        const mergedExtras = mergeBagExtras(bean.extras, currentDossier);
        await updateBean.mutateAsync({
          id: bean.id,
          patch: {
            roaster: values.roaster.trim(),
            name: values.name.trim(),
            country: values.country.trim() || null,
            region: values.region.trim() || null,
            producer: values.producer.trim() || null,
            processing: values.processing.trim() || null,
            variety: varieties.length ? varieties : null,
            altitude: altitude ?? null,
            species: values.species.trim() || null,
            decaf: values.decaf,
            decafProcess: values.decaf ? values.decafProcess.trim() || null : null,
            notes: values.notes.trim() || null,
            ...(mergedExtras !== null || bean.extras ? { extras: mergedExtras } : {}),
          },
        });
        if (batch) {
          await updateBatch.mutateAsync({
            id: batch.id,
            patch: {
              roastDate: values.roastDate || null,
              roastLevel: values.roastLevel.trim() || null,
              harvestDate: values.harvestDate.trim() || null,
              weightRemaining: validWeight,
              frozen: values.frozen,
            },
          });
        }
        if (loaded) {
          await updateWorkflow.mutateAsync({
            context: {
              coffeeName: values.name.trim(),
              coffeeRoaster: values.roaster.trim(),
            },
          });
        }
      }
      finishSuccess();
    } catch {
      // Mutation error state surfaces below.
    }
  };

  const addAsNewRoastToMatched = async () => {
    if (!duplicateMatch || pending || savedBag || savedBean) return;
    cancelInflightScan();
    try {
      const created = await addBatch.mutateAsync({
        beanId: duplicateMatch.bean.id,
        batch: buildBatchInput(values, parseWeight()),
      });
      const saved = { bean: duplicateMatch.bean, batch: created };
      setSaveStage({ kind: "bag-saved", ...saved });
      await selectBean.mutateAsync(saved);
      finishSuccess(duplicateMatch.bean);
    } catch {
      // Mutation error state surfaces below.
    }
  };

  const addNewRoast = async () => {
    if (!bean || pending) return;
    try {
      const created = await addBatch.mutateAsync({
        beanId: bean.id,
        batch: buildBatchInput(values, parseWeight(), today()),
      });
      if (loaded) {
        const saved = { bean, batch: created };
        setSaveStage({ kind: "bag-saved", ...saved });
        await selectBean.mutateAsync(saved);
      }
      onClose();
    } catch {
      // Mutation error state surfaces below.
    }
  };

  const archive = async () => {
    if (!bean || pending) return;
    if (!armedArchive) return setArmedArchive(true);
    try {
      await archiveBean.mutateAsync(bean.id);
      onClose();
    } catch {
      // Mutation error state surfaces below.
    }
  };

  const beanDisabled = Boolean(savedBean);
  const scanLocked = Boolean(savedBag || savedBean || pending);

  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && requestClose()}>
      <form
        ref={box}
        className="modal modal--bag"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onSubmit={submit}
      >
        <header className="modal__head modal__head--close">
          <div className="modal__titles">
            <h2 className="modal__h" id={titleId}>
              {archiveBag ? "Add to your packaging archive?" : isEdit && bean ? bean.name : "Add bag"}
            </h2>
          </div>
          <button
            type="button"
            className="modal__close"
            onClick={requestClose}
            disabled={pending}
            aria-label="Close"
          >
            ×
          </button>
        </header>

        {archiveBag ? (
          <BagArchiveStep bag={archiveBag} photos={photos} actions={archiveActions} onDone={onClose} />
        ) : (
        <>
        <div className="modal__body">
          {!isEdit && !isDecaidTablet && lookupStatus.data && (
            <BagScanPanel
              status={lookupStatus.data}
              photos={photos}
              maxPhotos={MAX_PHOTOS}
              prepProgress={scanState.scan.progress}
              photoNotice={scanState.photoNotice}
              phase={scanState.scan.phase}
              summary={scanState.summary}
              error={scanState.error}
              bagWarnings={scanState.bagWarnings}
              lookupConflicts={scanState.lookupConflicts}
              candidates={scanState.candidates}
              hasIdentity={Boolean(values.roaster.trim() || values.name.trim())}
              busy={scanBusy}
              locked={scanLocked}
              onAddPhotos={(files) => void handleAddPhotos(files)}
              onReplacePhoto={(index, file) => void handleReplacePhoto(index, file)}
              onRemovePhoto={removePhoto}
              onScanBag={() => void scanBag()}
              onSearchWeb={() => void searchWeb()}
            />
          )}

          {duplicateMatch && (
            <div className="bagmatch" role="status">
              <div className="bagmatch__text">
                <span className="row__title">
                  Already in library: {duplicateMatch.bean.roaster} — {duplicateMatch.bean.name}
                </span>
                <span className="row__sub">
                  Add this bag as a new roast batch instead of creating a duplicate coffee.
                </span>
              </div>
              <button
                type="button"
                className="btn btn--quiet btn--compact"
                disabled={pending}
                onClick={() => void addAsNewRoastToMatched()}
              >
                Add as new roast
              </button>
            </div>
          )}

          <fieldset disabled={Boolean(savedBag)} className="bagform__fields">
            <div className="bagform__stack">
              <div className="bagform__grid">
                <BagField
                  id="bag-roaster"
                  label="Roaster"
                  value={values.roaster}
                  disabled={beanDisabled}
                  onChange={(e) => edit("roaster", e.target.value)}
                  placeholder="Sey, La Cabra…"
                  autoCapitalize="words"
                  autoComplete="off"
                  spellCheck={false}
                  enterKeyHint="next"
                  required
                />
                <BagField
                  id="bag-name"
                  label="Coffee"
                  value={values.name}
                  disabled={beanDisabled}
                  onChange={(e) => edit("name", e.target.value)}
                  placeholder="Pink Bourbon"
                  autoCapitalize="words"
                  autoComplete="off"
                  spellCheck={false}
                  enterKeyHint="next"
                  required
                />
                <BagField
                  id="bag-country"
                  label="Country"
                  half
                  value={values.country}
                  disabled={beanDisabled}
                  onChange={(e) => edit("country", e.target.value)}
                  placeholder="Colombia, Ethiopia…"
                  autoCapitalize="words"
                  autoComplete="off"
                  enterKeyHint="next"
                />
                <BagField
                  id="bag-region"
                  label="Region"
                  half
                  value={values.region}
                  disabled={beanDisabled}
                  onChange={(e) => edit("region", e.target.value)}
                  placeholder="Huila, Yirgacheffe…"
                  autoCapitalize="words"
                  autoComplete="off"
                  enterKeyHint="next"
                />
                <BagField
                  id="bag-producer"
                  label="Producer / Farm"
                  value={values.producer}
                  disabled={beanDisabled}
                  onChange={(e) => edit("producer", e.target.value)}
                  placeholder="Finca El Paraíso…"
                  autoCapitalize="words"
                  autoComplete="off"
                  enterKeyHint="next"
                />
                <BagField
                  id="bag-process"
                  label="Process"
                  value={values.processing}
                  disabled={beanDisabled}
                  onChange={(e) => edit("processing", e.target.value)}
                  placeholder="Washed, Natural, Honey…"
                  autoCapitalize="words"
                  autoComplete="off"
                  enterKeyHint="next"
                />
                <BagField
                  id="bag-variety"
                  label="Variety"
                  value={values.variety}
                  disabled={beanDisabled}
                  onChange={(e) => edit("variety", e.target.value)}
                  placeholder="Gesha, SL28"
                  autoCapitalize="words"
                  autoComplete="off"
                  enterKeyHint="next"
                />
                <BagField
                  id="bag-altitude"
                  label="Elevation (m)"
                  num
                  value={values.altitude}
                  disabled={beanDisabled}
                  onChange={(e) => edit("altitude", e.target.value)}
                  placeholder="1800–2100"
                  autoComplete="off"
                  enterKeyHint="next"
                />
                <BagField
                  id="bag-roast-level"
                  label="Roast level"
                  value={values.roastLevel}
                  onChange={(e) => edit("roastLevel", e.target.value)}
                  placeholder="Light, Medium-light…"
                  autoCapitalize="words"
                  autoComplete="off"
                  enterKeyHint="next"
                />
                <BagField
                  id="bag-roast"
                  label="Roast date"
                  num
                  type="date"
                  max={today()}
                  value={values.roastDate}
                  onChange={(e) => edit("roastDate", e.target.value)}
                />
                <BagField
                  id="bag-harvest"
                  label="Harvest"
                  half
                  value={values.harvestDate}
                  onChange={(e) => edit("harvestDate", e.target.value)}
                  placeholder="2026"
                  autoComplete="off"
                  enterKeyHint="next"
                />
                <BagField
                  id="bag-weight"
                  label={isEdit ? "Remaining (g)" : "Bag weight (g)"}
                  half
                  num
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  value={values.weight}
                  onChange={(e) => edit("weight", e.target.value)}
                />
                <BagField
                  id="bag-notes"
                  label="Tasting notes"
                  span
                  value={values.notes}
                  disabled={beanDisabled}
                  onChange={(e) => edit("notes", e.target.value)}
                  placeholder="Strawberry, cacao…"
                  autoComplete="off"
                  enterKeyHint="done"
                />
              </div>

              <div className="bagform__flags">
                <button
                  type="button"
                  className={`btn btn--compact ${values.frozen ? "" : "btn--quiet"}`}
                  aria-pressed={values.frozen}
                  onClick={() => edit("frozen", !values.frozen)}
                >
                  {values.frozen ? "Frozen" : "Freeze bag"}
                </button>
                <button
                  type="button"
                  className={`btn btn--compact ${values.decaf ? "" : "btn--quiet"}`}
                  aria-pressed={values.decaf}
                  disabled={beanDisabled}
                  onClick={() => edit("decaf", !values.decaf)}
                >
                  Decaf
                </button>
              </div>

              <BagContextSection
                open={contextOpen}
                hasContent={Boolean(currentDossier)}
                disabled={beanDisabled}
                farmStory={values.farmStory}
                producerNotes={values.producerNotes}
                roasterRecipeNotes={values.roasterRecipeNotes}
                roasterRecipe={dossierMeta.roasterRecipe}
                sources={dossierMeta.sources}
                onToggle={() => setContextOpen((v) => !v)}
                onChange={(field, value) => edit(field, value)}
              />
            </div>
          </fieldset>

          {selectBean.isError ? (
            <p className="err" role="alert">Saved, but not loaded. Retry loading without creating another roast.</p>
          ) : savedBean && addBatch.isError ? (
            <p className="err" role="alert">Coffee saved, but the roast wasn’t. Try again to save and load the roast.</p>
          ) : failed && (
            <p className="err" role="alert">Could not save changes. Check that Decaid is reachable.</p>
          )}
        </div>

        <footer className="modal__foot">
          {isEdit && !savedBag && (
            <>
              <button
                type="button"
                className={`btn btn--compact ${armedArchive ? "btn--danger" : "btn--quiet"}`}
                onClick={archive}
                disabled={pending}
              >
                {armedArchive ? "Confirm archive" : "Archive"}
              </button>
              <button
                type="button"
                className="btn btn--quiet btn--compact"
                onClick={addNewRoast}
                disabled={pending}
              >
                + New roast
              </button>
            </>
          )}
          <span className="actions__end" />
          <button type="submit" className="btn" disabled={(!ready && !savedBag) || pending}>
            {savedBag ? (pending ? "Loading…" : "Retry loading") : pending ? "Saving…" : isEdit ? "Save changes" : "Save & load bag"}
          </button>
        </footer>
        </>
        )}
      </form>
    </div>
  );
}
