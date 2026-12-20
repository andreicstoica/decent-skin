import { restUrl } from "../api/gateway";
import { safeExternalUrl } from "../api/bagDossier";
import type { BagCandidate, BagLookupStatus } from "../api/bagLookup";
import type { PreparedPhoto } from "../api/imagePrep";
import { CameraIcon, PhotoLibraryIcon } from "./ui/icons";

export type ScanPhase = "idle" | "preparing" | "reading" | "searching" | "done";

const PHASE_LABEL: Record<Exclude<ScanPhase, "idle">, string> = {
  preparing: "Preparing photo…",
  reading: "Reading bag…",
  searching: "Searching roaster page…",
  done: "Filled",
};

interface BagScanPanelProps {
  status: BagLookupStatus;
  photos: PreparedPhoto[];
  maxPhotos?: number;
  prepProgress?: { done: number; total: number } | null;
  photoNotice?: string | null;
  phase: ScanPhase;
  summary: string | null;
  error: string | null;
  bagWarnings: string[];
  lookupConflicts: string[];
  candidates: BagCandidate[];
  hasIdentity: boolean;
  busy: boolean;
  locked: boolean;
  onAddPhotos: (files: File[]) => void;
  onReplacePhoto: (index: number, file: File | undefined) => void;
  onRemovePhoto: (index: number) => void;
  onScanBag: () => void;
  onSearchWeb: () => void;
}

export function BagScanPanel({
  status,
  photos,
  maxPhotos = 2,
  prepProgress = null,
  photoNotice = null,
  phase,
  summary,
  error,
  bagWarnings,
  lookupConflicts,
  candidates,
  hasIdentity,
  busy,
  locked,
  onAddPhotos,
  onReplacePhoto,
  onRemovePhoto,
  onScanBag,
  onSearchWeb,
}: BagScanPanelProps) {
  if (status.state === "unavailable") return null;

  const hasPhoto = photos.length > 0;
  const remaining = maxPhotos - photos.length;
  const notices = [...new Set([...bagWarnings, ...lookupConflicts])];
  const statusLabel =
    phase === "idle"
      ? null
      : phase === "preparing" && prepProgress && prepProgress.total > 1
        ? `Preparing ${prepProgress.done + 1}/${prepProgress.total}…`
        : PHASE_LABEL[phase];

  return (
    <section className="bagscan" aria-label="Scan coffee bag">
      {status.state === "unconfigured" ? (
        <div className="bagscan__setup">
          <div className="bagscan__head">
            <span className="lbl">Photo lookup</span>
            <span className="tag tag--quiet">Needs API key</span>
          </div>
          <p className="row__sub">
            Add your Gemini API key in{" "}
            <a
              className="update-link"
              href={restUrl("/plugins/settings.reaplugin/ui?backName=Cubby")}
            >
              Decaid → Plugins → Bag Lookup
            </a>{" "}
            to scan bag photos, or enter details manually below.
          </p>
        </div>
      ) : (
        <>
          <div className="bagscan__head">
            <span className="lbl">Scan bag</span>
            {statusLabel ? (
              <span className="tag tag--quiet num" role="status">
                {statusLabel}
              </span>
            ) : hasPhoto ? (
              <span className="lbl num">{photos.length}/{maxPhotos}</span>
            ) : (
              <span className="lbl">Up to {maxPhotos} photos</span>
            )}
          </div>

          {hasPhoto && (
            <div className="bagscan__tray">
              {photos.map((photo, index) => (
                <div className="bagscan__preview" key={index}>
                  <label className={`bagscan__preview-hit ${locked ? "is-disabled" : ""}`}>
                    <img
                      className="bagscan__thumb"
                      src={photo.previewUrl}
                      alt={`Coffee bag photo ${index + 1}`}
                    />
                    <span className="bagscan__meta">
                      <span className="row__title">Photo {index + 1}</span>
                      <span className="row__sub">
                        <span className="num">{Math.max(1, Math.round(photo.bytes / 1024))} KB</span> · Tap to replace
                      </span>
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      aria-label={`Replace photo ${index + 1}`}
                      disabled={locked}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        onReplacePhoto(index, f);
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    className="modal__close bagscan__rm"
                    aria-label={`Remove photo ${index + 1}`}
                    disabled={locked}
                    onClick={() => onRemovePhoto(index)}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}

          {remaining > 0 && (
            <div className={`bagscan__pickers ${hasPhoto ? "bagscan__pickers--compact" : ""}`}>
              <label className={`bagscan__picker ${locked ? "is-disabled" : ""}`}>
                <CameraIcon />
                <span>Take photo</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="sr-only"
                  aria-label="Take photo"
                  disabled={locked}
                  onChange={(e) => {
                    const picked = e.target.files ? Array.from(e.target.files) : [];
                    e.target.value = "";
                    if (picked.length) onAddPhotos(picked);
                  }}
                />
              </label>
              <label className={`bagscan__picker ${locked ? "is-disabled" : ""}`}>
                <PhotoLibraryIcon />
                <span>Photo library</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple={remaining > 1}
                  className="sr-only"
                  aria-label="Photo library"
                  disabled={locked}
                  onChange={(e) => {
                    const picked = e.target.files ? Array.from(e.target.files) : [];
                    e.target.value = "";
                    if (picked.length) onAddPhotos(picked);
                  }}
                />
              </label>
            </div>
          )}

          {(hasPhoto || hasIdentity) && (
            <div className="bagscan__acts">
              {hasPhoto && (
                <button
                  type="button"
                  className={`btn btn--quiet bagscan__scan ${phase !== "done" ? "marked" : ""}`}
                  disabled={busy || locked}
                  onClick={onScanBag}
                >
                  {phase === "reading"
                    ? "Reading bag…"
                    : phase === "searching"
                      ? "Searching…"
                      : "Scan & fill"}
                </button>
              )}
              {hasIdentity && (
                <button
                  type="button"
                  className="btn btn--quiet btn--compact"
                  disabled={busy || locked}
                  onClick={onSearchWeb}
                >
                  Search web
                </button>
              )}
            </div>
          )}

          <p className="row__sub bagscan__note">
            Photos are sent to Google Gemini · Review before saving.
          </p>

          {photoNotice && <p className="row__sub">{photoNotice}</p>}
          {summary && <p className="row__sub">{summary}</p>}
          {notices.length > 0 && (
            <ul className="bagscan__list">
              {notices.map((notice) => (
                <li className="row__sub" key={notice}>
                  {notice}
                </li>
              ))}
            </ul>
          )}
          {candidates.length > 0 && (
            <div className="bagscan__cands">
              <span className="lbl">Possible pages</span>
              {candidates.map((c) => {
                const safeHref = safeExternalUrl(c.url);
                if (!safeHref) return null;
                return (
                  <div className="bagscan__cand" key={safeHref}>
                    <a
                      className="update-link"
                      href={safeHref}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {c.title}
                    </a>
                    {c.why && <span className="row__sub">{c.why}</span>}
                  </div>
                );
              })}
            </div>
          )}
          {error && (
            <p className="err" role="alert">
              {error}
            </p>
          )}
        </>
      )}
    </section>
  );
}
