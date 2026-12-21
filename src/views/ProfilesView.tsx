import { useMemo, useState } from "react";
import { useProfiles, type ProfileRecord } from "../api/useProfiles";
import { isCurrentProfile } from "../api/currentProfile";
import { useWorkflow } from "../api/useWorkflow";
import {
  MAX_FAVORITES,
  useFavorites,
  useSelectProfile,
  useToggleFavorite,
} from "../api/useFavorites";
import { ProfileSpark } from "../components/ui/ProfileSpark";
import { ProfileModal } from "../components/ProfileModal";
import { StarIcon } from "../components/ui/icons";
import { InUseBadge } from "../components/ui/InUseBadge";
import { factsOf, shortName, styleLabel, styleOf, styleRank } from "../api/profileStyle";

interface ProfilesViewProps {
  /** Called after a profile is loaded as a 1-off, so the shot can start. */
  onOneOffLoaded: () => void;
}

export function ProfilesView({ onOneOffLoaded }: ProfilesViewProps) {
  const { data: profiles, isLoading } = useProfiles();
  const { data: workflow } = useWorkflow();
  const { favoriteIds, oneOffReturnId } = useFavorites();
  const select = useSelectProfile();
  const toggleFavorite = useToggleFavorite();
  const [query, setQuery] = useState("");
  const [selectedStyle, setSelectedStyle] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const full = favoriteIds.length >= MAX_FAVORITES;
  const busy = select.isPending;

  const styles = useMemo(() => {
    const set = new Set<string>();
    for (const record of profiles ?? []) set.add(styleOf(record));
    return [...set].sort((a, b) => styleRank(a) - styleRank(b));
  }, [profiles]);

  const activeStyle = selectedStyle && styles.includes(selectedStyle) ? selectedStyle : null;

  const entries = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (profiles ?? [])
      .map((record) => ({
        record,
        name: shortName(record.profile.title),
        style: styleOf(record),
      }))
      .filter(({ record, style }) => {
        if (activeStyle && style !== activeStyle) return false;
        if (needle && !record.profile.title.toLowerCase().includes(needle)) return false;
        return true;
      })
      .sort((a, b) => styleRank(a.style) - styleRank(b.style));
  }, [profiles, query, activeStyle]);

  // A 1-off from inside a 1-off keeps the original way back.
  const returnToId =
    oneOffReturnId ?? profiles?.find((record) => isCurrentProfile(record, workflow))?.id ?? null;

  const open = profiles?.find((record) => record.id === openId);
  const close = () => setOpenId(null);

  const loadOneOff = (record: ProfileRecord) =>
    select.mutate(
      { record, returnToId },
      {
        onSuccess: () => {
          close();
          onOneOffLoaded();
        },
      },
    );

  const loadForGood = (record: ProfileRecord) =>
    select.mutate({ record }, { onSuccess: close });

  if (isLoading) return <div className="panel" />;

  return (
    <div className="panel picks">
      <div className="picks__head">
        <div className="picks__top">
          <input
            className="search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${profiles?.length ?? 0} profiles`}
            aria-label="Search profiles"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
          />
          <span className="lbl picks__count">
            <span className="num">
              {favoriteIds.length}/{MAX_FAVORITES}
            </span>{" "}
            pinned
          </span>
        </div>
        {styles.length > 1 && (
          <div className="picks__filters" role="group" aria-label="Filter by profile style">
            {styles.map((style) => {
              const on = activeStyle === style;
              return (
                <button
                  type="button"
                  key={style}
                  className={`pill ${on ? "pill--on" : ""}`}
                  aria-pressed={on}
                  onClick={() => setSelectedStyle(on ? null : style)}
                >
                  {styleLabel(style)}
                </button>
              );
            })}
          </div>
        )}
        <div className="picks__cols">
          <span className="lbl">Profile</span>
          <span className="lbl pick__n">Peak bar</span>
          <span className="lbl pick__n">Max time</span>
          <span className="lbl pick__n">Out</span>
          <span className="lbl pick__shape">
            <span className="key"><i className="key__sw key__sw--pressure" />pressure</span>
            <span className="key"><i className="key__sw key__sw--flow" />flow</span>
          </span>
          <span />
        </div>
      </div>

      {entries.length === 0 ? (
        <div className="empty empty--inline">
          <h2 className="empty__h">
            {query.trim() ? `Nothing matches “${query}”` : "No profiles in this category"}
          </h2>
          <p className="empty__p">Clear the filter to see every installed profile.</p>
          {(query.trim() || activeStyle) && (
            <button
              type="button"
              className="btn btn--quiet"
              onClick={() => {
                setQuery("");
                setSelectedStyle(null);
              }}
            >
              Show all profiles
            </button>
          )}
        </div>
      ) : (
        <div className="rows">
          {entries.map(({ record, name, style }) => {
            const on = isCurrentProfile(record, workflow);
            const pinned = favoriteIds.includes(record.id);
            const pinning = toggleFavorite.isPending && toggleFavorite.variables === record.id;
            const facts = factsOf(record);
            const category = styleLabel(style);
            const showCategory = !name.toLowerCase().startsWith(category.toLowerCase());
            const notes = record.profile.notes?.trim();
            return (
              <div key={record.id} className={`pick ${on ? "pick--on" : ""}`}>
                {/* The button's ::after covers the row; the star sits above it. */}
                <button
                  type="button"
                  className="pick__hit"
                  aria-current={on ? "true" : undefined}
                  aria-haspopup="dialog"
                  onClick={() => setOpenId(record.id)}
                >
                  <span className="pick__head">
                    <span className="row__title truncate">{name}</span>
                    {on && <InUseBadge />}
                  </span>
                  {(showCategory || notes) && (
                    <span className="row__sub pick__notes truncate">
                      {showCategory && <span>{category}</span>}
                      {showCategory && notes && <span className="inline-sep" aria-hidden="true">•</span>}
                      {notes && <span>{notes}</span>}
                    </span>
                  )}
                </button>
                <span className="num pick__n">
                  {facts.peakBar === null ? "—" : facts.peakBar.toFixed(1)}
                </span>
                <span className="num pick__n">
                  {facts.seconds ? <>{facts.seconds}<span className="unit"> s</span></> : "—"}
                </span>
                <span className="num pick__n">
                  {facts.outGrams === null ? "—" : <>{facts.outGrams}<span className="unit"> g</span></>}
                </span>
                <span className="pick__shape">
                  <ProfileSpark steps={record.profile.steps ?? []} />
                </span>
                <span className="pick__acts">
                  <button
                    type="button"
                    className={`pin ${pinned ? "pin--on" : ""}`}
                    aria-pressed={pinned}
                    aria-label={pinned ? `Unpin ${name}` : `Pin ${name}`}
                    title={!pinned && full ? `${MAX_FAVORITES} favorites pinned. Unpin one first.` : undefined}
                    onClick={() => toggleFavorite.mutate(record.id)}
                    disabled={pinning || (!pinned && full)}
                  >
                    <StarIcon filled={pinned} />
                  </button>
                </span>
              </div>
            );
          })}
        </div>
      )}

      {open && (
        <ProfileModal
          record={open}
          loaded={isCurrentProfile(open, workflow)}
          pinned={favoriteIds.includes(open.id)}
          pinnedCount={favoriteIds.length}
          busy={busy}
          loadFailed={select.isError && select.variables?.record.id === open.id}
          pinning={toggleFavorite.isPending && toggleFavorite.variables === open.id}
          onClose={close}
          onOneOff={() => loadOneOff(open)}
          onLoad={() => loadForGood(open)}
          onTogglePin={() => toggleFavorite.mutate(open.id)}
        />
      )}
    </div>
  );
}
