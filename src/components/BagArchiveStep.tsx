import { useState } from "react";
import type { ArchiveBag, useArchiveActions } from "../api/bagArchive";
import type { PreparedPhoto } from "../api/imagePrep";

interface BagArchiveStepProps {
  bag: ArchiveBag;
  photos: PreparedPhoto[];
  actions: ReturnType<typeof useArchiveActions>;
  onDone: () => void;
}

export function BagArchiveStep({ bag, photos, actions, onDone }: BagArchiveStepProps) {
  const [picked, setPicked] = useState(0);
  const { add, undo, pending } = actions;

  const facts = [
    bag.roasterCountry && `Roasted in ${bag.roasterCountry}`,
    bag.country && `Grown in ${bag.country}`,
    bag.processing,
    bag.variety?.join(", "),
  ].filter(Boolean);
  const photo = photos[picked];
  const error = undo.error ?? add.error;

  let status = "The photo and these details will be public on your site.";
  if (undo.isSuccess) status = "Removed. It will leave your site after the next update.";
  else if (add.isSuccess) {
    status = add.data.rebuilding
      ? "Added. It should be on your site in a few minutes."
      : "Added, but your site didn’t start updating. It will show after the next update.";
  }

  return (
    <>
      <div className="modal__body bagarchive">
        <div className="bagarchive__photos" role="group" aria-label="Photo to add">
          {photos.map((option, index) => (
            <button
              key={index}
              type="button"
              className="bagarchive__photo"
              aria-pressed={index === picked}
              aria-label={`Photo ${index + 1}`}
              disabled={photos.length === 1 || pending || add.isSuccess}
              onClick={() => setPicked(index)}
            >
              <img src={`data:image/jpeg;base64,${option.base64}`} alt="" />
            </button>
          ))}
        </div>
        {photos.length > 1 && !add.isSuccess && (
          <p className="row__sub">Pick the photo that shows the front of the bag.</p>
        )}
        <div>
          <p className="row__title">{bag.roaster} — {bag.name}</p>
          {facts.length > 0 && <p className="row__sub">{facts.join(" · ")}</p>}
        </div>
        <p className="row__sub" role="status">{status}</p>
        {error && <p className="err" role="alert">{error.message}</p>}
      </div>
      <footer className="modal__foot">
        {add.isSuccess && !undo.isSuccess && (
          <button type="button" className="btn btn--quiet" disabled={pending} onClick={() => undo.mutate(bag.id)}>
            {undo.isPending ? "Removing…" : "Undo"}
          </button>
        )}
        <span className="actions__end" />
        {add.isSuccess ? (
          <button type="button" className="btn" disabled={pending} onClick={onDone}>Done</button>
        ) : (
          <>
            <button type="button" className="btn btn--quiet" disabled={pending} onClick={onDone}>Not now</button>
            <button
              type="button"
              className="btn"
              disabled={pending || !photo}
              onClick={() => photo && add.mutate({ ...bag, photo: photo.base64 })}
            >
              {add.isPending ? "Adding…" : "Add to archive"}
            </button>
          </>
        )}
      </footer>
    </>
  );
}
