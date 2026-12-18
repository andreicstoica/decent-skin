import { useState } from "react";
import { ENJOYMENT, EXTRACTION_GROUPS, TASTE_GROUPS, toDecaidEnjoyment, type TasteGroup } from "../api/tasteVocab";
import { useAnnotate, useShot } from "../api/useShots";

/**
 * Tap-only by design. Typing on the machine tablet is the worst part of logging,
 * so every field here is a chip; free text belongs on the phone afterwards.
 */
export function RateShotView({ id, onDone }: { id: string; onDone: () => void }) {
  const { data: shot } = useShot(id);
  const annotate = useAnnotate(id);
  const [enjoyment, setEnjoyment] = useState<number | undefined>();
  const [taste, setTaste] = useState<Record<string, string>>({});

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
    <div className="rate__row" key={group.key}>
      <span className="row__title rate__label">{group.label}</span>
      <div className="chips">
        {group.options.map((option) => {
          const on = taste[group.key] === option;
          return (
            <button
              type="button"
              key={option}
              className={`chip ${on ? "chip--on" : ""}`}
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

  return (
    <div className="panel">
      <div className="sheet rate">
        <div className="rate__head">
          <h2 className="rate__h">How was that shot?</h2>
          <span className="row__sub">
            {[ctx?.coffeeName, ctx?.grinderSetting && `grind ${ctx.grinderSetting}`]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>

        <h3 className="lbl rate__section">Extraction</h3>
        {EXTRACTION_GROUPS.map(renderGroup)}

        <h3 className="lbl rate__section rate__section--sub">Taste</h3>
        {TASTE_GROUPS.map(renderGroup)}

        <div className="rate__row">
          <span className="row__title rate__label">Enjoyment</span>
          <div className="chips">
            {ENJOYMENT.map((n) => (
              <button
                type="button"
                key={n}
                className={`chip num ${enjoyment === n ? "chip--on" : ""}`}
                aria-pressed={enjoyment === n}
                onClick={() => setEnjoyment(enjoyment === n ? undefined : n)}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <div className="rate__actions">
          <button
            type="button"
            className={`btn rate__btn${anything ? "" : " btn--quiet"}`}
            onClick={anything ? save : onDone}
            disabled={anything && annotate.isPending}
          >
            {anything ? (annotate.isPending ? "Saving…" : "Save") : "Skip"}
          </button>
        </div>
        {annotate.isError && (
          <p className="err" role="alert">Could not save. It is still in Shots if you want to try again.</p>
        )}
      </div>
    </div>
  );
}
