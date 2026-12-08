import {
  formatRecipeSummary,
  safeExternalUrl,
  sourceHostname,
  type BagSource,
  type RoasterRecipe,
} from "../api/bagDossier";

interface BagContextSectionProps {
  open: boolean;
  hasContent: boolean;
  disabled: boolean;
  farmStory: string;
  producerNotes: string;
  roasterRecipeNotes: string;
  roasterRecipe?: RoasterRecipe | null;
  sources: BagSource[];
  onToggle: () => void;
  onChange: (field: "farmStory" | "producerNotes" | "roasterRecipeNotes", value: string) => void;
}

export function BagContextSection({
  open,
  hasContent,
  disabled,
  farmStory,
  producerNotes,
  roasterRecipeNotes,
  roasterRecipe,
  sources,
  onToggle,
  onChange,
}: BagContextSectionProps) {
  const recipeTags = formatRecipeSummary(roasterRecipe);

  return (
    <section className="bagctx">
      <button
        type="button"
        className="bagctx__toggle"
        aria-expanded={open}
        onClick={onToggle}
      >
        <span className="lbl">Origin &amp; roaster context</span>
        <span className="row__sub">
          {open ? "Hide" : hasContent ? "Show" : "Add"}
        </span>
      </button>

      {open && (
        <div className="bagctx__body">
          {recipeTags.length > 0 && (
            <div className="bagctx__tags" aria-label="Roaster brew targets">
              {recipeTags.map((tag) => (
                <span className="tag tag--quiet num" key={tag}>
                  {tag}
                </span>
              ))}
            </div>
          )}

          <div className="bagform__cell">
            <label className="lbl" htmlFor="bag-farm-story">Farm &amp; origin story</label>
            <textarea
              id="bag-farm-story"
              className="notes"
              value={farmStory}
              disabled={disabled}
              onChange={(e) => onChange("farmStory", e.target.value)}
              placeholder="Terroir, processing details, or story from the bag and roaster page…"
            />
          </div>

          <div className="bagform__cell">
            <label className="lbl" htmlFor="bag-producer-notes">Producer notes</label>
            <textarea
              id="bag-producer-notes"
              className="notes"
              value={producerNotes}
              disabled={disabled}
              onChange={(e) => onChange("producerNotes", e.target.value)}
              placeholder="Notes from the farmer, mill, or lot producer…"
            />
          </div>

          <div className="bagform__cell">
            <label className="lbl" htmlFor="bag-roaster-recipe">Roaster recipe</label>
            <textarea
              id="bag-roaster-recipe"
              className="notes"
              value={roasterRecipeNotes}
              disabled={disabled}
              onChange={(e) => onChange("roasterRecipeNotes", e.target.value)}
              placeholder="Recommended brew parameters, rest window, or extraction tips…"
            />
          </div>

          {sources.length > 0 && (
            <div className="bagctx__sources">
              <span className="lbl">Sources</span>
              <div className="bagctx__links">
                {sources.map((s) => {
                  const safeHref = safeExternalUrl(s.url);
                  if (!safeHref) return null;
                  return (
                    <a
                      className="bagctx__link"
                      key={safeHref}
                      href={safeHref}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <span className="bagctx__linktitle truncate">{s.title}</span>
                      <span className="row__sub num">{sourceHostname(safeHref)}</span>
                    </a>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
