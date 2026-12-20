import { useState } from "react";
import { ENJOYMENT, EXTRACTION_GROUPS, TASTE_GROUPS, type TasteGroup } from "../api/tasteVocab";
import "./RateShotPrototypes.css";

const directions = {
  A: "Studio sheet",
  B: "Enjoyment first",
  C: "Dial-in split",
} as const;
type Direction = keyof typeof directions;

export function RateShotPrototypesSection() {
  const [option, setOption] = useState<Direction>("A");
  const [taste, setTaste] = useState<Record<string, string | undefined>>({});
  const [score, setScore] = useState<number>();
  const [notes, setNotes] = useState("");
  const [result, setResult] = useState("");
  const ready = score !== undefined || Object.values(taste).some(Boolean) || !!notes.trim();

  function skip() {
    setTaste({});
    setScore(undefined);
    setNotes("");
    setResult("Skipped");
  }

  function group({ key, label, options, section }: TasteGroup) {
    return (
      <div className={`rsp-field rsp-${section}`} key={key} role="group" aria-label={label}>
        <strong>{label}</strong>
        <div className="rsp-choices">
          {options.map(value => (
            <button
              key={value}
              type="button"
              aria-pressed={taste[key] === value}
              onClick={() => {
                setTaste({ ...taste, [key]: taste[key] === value ? undefined : value });
                setResult("");
              }}
            >{value}</button>
          ))}
        </div>
      </div>
    );
  }

  const scores = option === "C" ? [...ENJOYMENT.slice(1, 10), 0, 10] : ENJOYMENT;
  const title = <h3>How was that shot?</h3>;
  const facts = (
    <div className="rsp-facts">
      <div><strong>Neon Sorbet</strong> · grind 12</div>
      <span>18.0g → 36.2g · 28s · 1:2.0</span>
    </div>
  );
  const tasting = (
    <div className="rsp-tasting">
      {option === "A" && <h4>Extraction</h4>}
      {EXTRACTION_GROUPS.map(group)}
      {option === "A" && <h4>Taste</h4>}
      {TASTE_GROUPS.map(group)}
    </div>
  );
  const enjoyment = (
    <div className="rsp-rating" role="group" aria-label="Enjoyment">
      <div className="rsp-heading">
        <strong>Enjoyment</strong>
        <span><b>{score ?? "–"}</b> / 10</span>
      </div>
      <div className="rsp-scores">
        {scores.map(n => (
          <button
            key={n}
            type="button"
            data-filled={option === "B" && score !== undefined && n < score}
            aria-pressed={score === n}
            onClick={() => {
              setScore(score === n ? undefined : n);
              setResult("");
            }}
          >{n}</button>
        ))}
      </div>
    </div>
  );
  const noteField = (
    <label className="rsp-notes">
      <span>Notes <small>Optional</small></span>
      <textarea
        rows={option === "B" ? 1 : 2}
        value={notes}
        onChange={event => {
          setNotes(event.target.value);
          setResult("");
        }}
        onKeyDown={event => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
      />
    </label>
  );
  const actions = (
    <div className="rsp-actions">
      <span role="status">{result}</span>
      <button type="button" className="btn btn--quiet" onClick={skip}>Skip</button>
      <button className="btn" type="submit" disabled={!ready}>Save</button>
    </div>
  );

  return (
    <section className="ks__sec rsp" id="rate-shot-prototypes">
      <div className="ks__sec-head rsp-switch" role="group" aria-label="Rating layout">
        <h2>Rate shot</h2>
        {(["A", "B", "C"] as const).map(key => (
          <button key={key} type="button" aria-pressed={option === key} onClick={() => setOption(key)}>
            Option {key}
          </button>
        ))}
        <span>{directions[option]}</span>
      </div>
      <form
        className={`rsp-frame rsp-${option}`}
        onSubmit={event => {
          event.preventDefault();
          if (ready) setResult("Saved in preview");
        }}
      >
        {option === "C" ? (
          <>
            <div className="rsp-column">{title}{tasting}{noteField}</div>
            <div className="rsp-column rsp-rail">{facts}{enjoyment}{actions}</div>
          </>
        ) : (
          <>
            <header>{title}{facts}</header>
            {option === "A" ? (
              <>
                {tasting}
                <div className="rsp-column">{enjoyment}{noteField}{actions}</div>
              </>
            ) : (
              <>
                {enjoyment}
                {tasting}
                <footer>{noteField}{actions}</footer>
              </>
            )}
          </>
        )}
      </form>
    </section>
  );
}
