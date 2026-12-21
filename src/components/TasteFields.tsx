import { EXTRACTION_GROUPS, TASTE_GROUPS, type TasteGroup } from "../api/tasteVocab";

export function TasteFields({ selected, onToggle }: {
  selected: Record<string, string>;
  onToggle: (key: string, option: string) => void;
}) {
  const renderGroup = ({ key, label, options }: TasteGroup) => (
    <div className="rate-sheet__group" key={key}>
      <span className="rate-sheet__label">{label}</span>
      <div className="rate-sheet__seg" role="group" aria-label={label}>
        {options.map((option) => (
          <button key={option} type="button" className="rate-sheet__seg-btn"
            aria-pressed={selected[key] === option} onClick={() => onToggle(key, option)}>
            {option}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="rate-sheet__left">
      <h3 className="rate-sheet__section">Extraction</h3>
      {EXTRACTION_GROUPS.map(renderGroup)}

      <h3 className="rate-sheet__section">Taste</h3>
      <div className="rate-sheet__taste-grid">
        {TASTE_GROUPS.map(renderGroup)}
      </div>
    </div>
  );
}
