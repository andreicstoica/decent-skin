import { always, eventually, next, now } from "@antithesishq/bombadil";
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
  const sheet = document.querySelector(".rate-sheet");
  return {
    topbar: document.querySelector(".topbar") !== null,
    tabs: [...document.querySelectorAll('.topbar [aria-current="page"]')].map((tab) => tab.textContent),
    asleep: document.querySelector(".sleep") !== null,
    rating: sheet && {
      picked: sheet.querySelectorAll('[aria-pressed="true"]').length,
      notes: sheet.querySelector("textarea")?.value ?? "",
    },
  };
});

export const noBrokenText = always(() => !/\bNaN\b|\bundefined\b|\[object Object\]|Invalid Date|Infinity/.test(text.current));

export const oneTabIsSelected = always(() => !screen.current.topbar || screen.current.tabs.length === 1);

const clockIsWrong = () => mock.current.machine !== null && mock.current.machine !== "sleeping" && screen.current.asleep;
export const wakingClearsTheSleepClock = always(now(clockIsWrong).implies(eventually(() => !clockIsWrong()).within(1, "seconds")));

const blank = () => screen.current.rating === null || (screen.current.rating.picked === 0 && screen.current.rating.notes === "");
/**
 * A rating belongs to one shot: when another is saved, its sheet starts empty.
 * A pull under the minimum length is saved and then deleted, and the sheet on screen rightly stays.
 */
export const ratingStaysWithItsShot = always(() => {
  const before = mock.current.shotCount;
  if (blank()) return true;
  return next(() => {
    const saved = mock.current.shotCount;
    return saved <= before || eventually(() => blank() || mock.current.shotCount < saved).within(1, "seconds");
  });
});
