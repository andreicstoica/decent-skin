import { useId, useState } from "react";
import { ENJOYMENT, EXTRACTION_GROUPS, TASTE_GROUPS, toDecaidEnjoyment, type TasteGroup } from "../api/tasteVocab";
import { useAnnotate, useShot } from "../api/useShots";
import "./RateShotView.css";

/**
 * Tap-only two-column studio sheet. Typing on the machine tablet is the worst
 * part of logging, so every field is a fast wet-hand tap target and Skip/Save
 * shares one full-width action.
 */
export function RateShotView({ id, onDone }: { id: string; onDone: () => void }) {
  const { data: shot } = useShot(id);
  const annotate = useAnnotate(id);
  const [enjoyment, setEnjoyment] = useState<number | undefined>();
  const [taste, setTaste] = useState<Record<string, string>>({});
  const uid = useId();

  const ctx = shot?.workflow?.context;
  const anything = enjoyment !== undefined || Object.keys(taste).length > 0;

  const save = () =>
    annotate.mutate(
      {
        ...(enjoyment !== undefined ? { enjoyment: toDecaidEnjoyment(enjoyment) } : {}),
        ...(Object.keys(taste).length > 0 ? { extras: taste } : {}),
      },
      { onSuccess: onDone },
    );

  const renderGroup = (group: TasteGroup) => (
    <div className="rate-sheet__group" key={group.key}>
      <span className="rate-sheet__label" id={`${uid}-taste-${group.key}`}>{group.label}</span>
      <div className="rate-sheet__seg" role="group" aria-labelledby={`${uid}-taste-${group.key}`}>
        {group.options.map((option) => {
          const on = taste[group.key] === option;
          return (
            <button
              type="button"
              key={option}
              className="rate-sheet__seg-btn"
              aria-pressed={on}
              onClick={() =>
                setTaste((prev) => {
                  const next = { ...prev };
                  if (on) delete next[group.key];
                  else next[group.key] = option;
                  return next;
                })
              }
            >
              {option}
            </button>
          );
        })}
      </div>
    </div>
  );

  const meta = [ctx?.coffeeName, ctx?.grinderSetting && `grind ${ctx.grinderSetting}`]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="panel">
      <div className="rate-sheet">
        <header className="rate-sheet__head">
          <h2 className="rate-sheet__h">How was that shot?</h2>
          {meta && <span className="rate-sheet__meta">{meta}</span>}
        </header>

        <div className="rate-sheet__left">
          <h3 className="rate-sheet__section">Extraction</h3>
          {EXTRACTION_GROUPS.map(renderGroup)}

          <h3 className="rate-sheet__section">Taste</h3>
          <div className="rate-sheet__taste-grid">
            {TASTE_GROUPS.map(renderGroup)}
          </div>
        </div>

        <div className="rate-sheet__right">
          <div className="rate-sheet__group">
            <div className="rate-sheet__enjoy-head">
              <span className="rate-sheet__label" id={`${uid}-enjoy`}>Enjoyment</span>
              <span
                className={`rate-sheet__enjoy-val num ${enjoyment === undefined ? "rate-sheet__enjoy-val--empty" : ""}`}
              >
                {enjoyment === undefined ? "—" : (
                  <>
                    {enjoyment}
                    <span className="rate-sheet__enjoy-max"> / 10</span>
                  </>
                )}
              </span>
            </div>
            <div className="rate-sheet__scores" role="group" aria-labelledby={`${uid}-enjoy`}>
              {ENJOYMENT.map((n) => (
                <button
                  type="button"
                  key={n}
                  className={`rate-sheet__score num ${n === 0 ? "rate-sheet__score--zero" : ""}`}
                  aria-pressed={enjoyment === n}
                  onClick={() => setEnjoyment(enjoyment === n ? undefined : n)}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="rate-sheet__actions">
          {annotate.isError && (
            <p className="err" role="alert">Could not save. It is still in Shots if you want to try again.</p>
          )}
          <button
            type="button"
            className={`btn rate__btn${anything ? "" : " btn--quiet"}`}
            onClick={anything ? save : onDone}
            disabled={anything && annotate.isPending}
          >
            {anything ? (annotate.isPending ? "Saving…" : "Save") : "Skip"}
          </button>
        </div>
      </div>
    </div>
  );
}
