import { always, eventually, type Formula, next, now } from "@antithesishq/bombadil";
import { actions, extract, registerCustomAction, weighted } from "@antithesishq/bombadil/browser";
import { isAction } from "@antithesishq/bombadil/actions";
import { clicks, inputs, reload, scroll, viewports, waitOnce } from "@antithesishq/bombadil/browser/defaults/actions";

export * from "@antithesishq/bombadil/browser/defaults/properties";

// ---- what Bombadil does ----

// The mock panel's menu is a native <select>, which headless Chrome cannot open.
const scenario = registerCustomAction("scenario", async (document, _window, id: string) => {
  const select = document.querySelector<HTMLSelectElement>('select[aria-label="Mock full-screen scenario"]');
  if (!select) throw new Error("The mock panel is not open");
  select.value = id;
  select.dispatchEvent(new Event("change", { bubbles: true }));
});
const scenarios = extract((state) =>
  [...state.document.querySelectorAll<HTMLOptionElement>('select[aria-label="Mock full-screen scenario"] option')].map((option) => option.value));

export const explore = weighted([
  // "Reset" wipes the mock and "–" hides its menu, which would end the interesting part of a run.
  [30, clicks.filter((action) => !(isAction(action, "Click") && /^(Reset|–)$/.test(action.Click.fingerprint.textContent ?? "")))],
  [3, actions(() => scenarios.current.map((id) => scenario(id)))],
  // A shot can finish whatever is on screen. At random it seldom does, so give it its own share.
  [2, actions(() => scenarios.current.includes("rate") ? [scenario("rate")] : [])],
  [4, inputs],
  [3, waitOnce],
  [2, scroll],
  [1, viewports],
  [1, reload],
]);

// ---- what must hold ----
// Time limits stay short: a random reload or tab change soon clears a wrong screen.

const text = extract((state) => state.document.body?.innerText ?? "");
/** The mock's own state, which is what a real Decaid would report. */
const mock = extract((state) => {
  const saved = JSON.parse(state.window.localStorage.getItem("cubby-mock") ?? "null") as { shots?: unknown[] } | null;
  return {
    machine: /mock DE1: (\w+)/.exec(state.document.body?.innerText ?? "")?.[1] ?? null,
    shotCount: saved?.shots?.length ?? 0,
  };
});
const screen = extract((state) => {
  const { document } = state;
  return {
    asleep: document.querySelector(".sleep") !== null,
    // React gives each new sheet's notes field a new id.
    ratingSheet: document.querySelector(".rate-sheet textarea")?.id ?? null,
  };
});

export const noBrokenText = always(() => !/\bNaN\b|\bundefined\b|\[object Object\]|Invalid Date|\bInfinity\b/.test(text.current));

const clockIsWrong = () => mock.current.machine !== null && !["sleeping", "schedIdle"].includes(mock.current.machine) && screen.current.asleep;
export const wakingClearsTheSleepClock = always(now(clockIsWrong).implies(eventually(() => !clockIsWrong()).within(1, "seconds")));

/** Within a few page states, about a third of a second. Counting states lets one slow action pass. */
const soon = (holds: () => boolean, states = 15): Formula => next(() => holds() || (states > 1 && soon(holds, states - 1)));

/**
 * A rating belongs to one shot: when another is saved, a new sheet replaces the one on screen.
 * A pull under the minimum length is saved and then deleted, and the sheet on screen rightly stays.
 */
export const eachShotGetsItsOwnRating = always(() => {
  const { ratingSheet } = screen.current;
  const { shotCount } = mock.current;
  if (ratingSheet === null) return true;
  return next(() => {
    const saved = mock.current.shotCount;
    return saved <= shotCount ||
      soon(() => screen.current.ratingSheet !== ratingSheet || mock.current.shotCount < saved);
  });
});
