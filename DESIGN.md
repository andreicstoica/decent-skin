# Cubby design rules

Cubby is an instrument panel for a Decent espresso machine. It is calm and
crisp: cobalt accent, hairline rules, 6 to 12px radii, tabular numbers, no
decoration. It runs on a landscape tablet (1280x800) at arm's length, and on
a phone (about 402px wide) through the QR link.

Read the topic file for the task you are doing. Each one traces to code.

| File | Read it when you |
| --- | --- |
| [docs/design/tokens.md](docs/design/tokens.md) | pick a color, radius, font, or z-index |
| [docs/design/layout.md](docs/design/layout.md) | space, align, or size anything, or touch a breakpoint |
| [docs/design/controls.md](docs/design/controls.md) | add a button, toggle, stepper, preset, tag, or field |
| [docs/design/motion.md](docs/design/motion.md) | add a transition, press state, or overlay |

## Rules that apply everywhere

1. **Tokens only.** Colors come from `hsl(var(--token))` in `src/index.css`.
   Never write a hex, `rgb()`, or named color in a component. A raw value
   breaks dark mode, because only the tokens are redefined there.
2. **Reuse the shared classes.** A new button is `.btn`, not a new
   `.feature-btn`. If a shared class is one size off, add one scoped rule
   (see `.clean .btn` in `src/components/CleaningWizard.css`). A duplicated
   button class drifts within one release.
3. **Touch targets are at least 44px** (`--hit`). The tablet is used with wet
   hands, mid-shot. Small text is fine; small targets are not.
4. **Geist for UI, Allo for names and headings.** Use `.num` for tabular
   Geist digits and `.lbl` for secondary labels. Keep units with their
   values. Allo belongs to the shared title selectors in `src/index.css`.
   Live readings change every 100ms and need stable digit widths.
5. **Browser floor is Chrome 90 and Safari 14.** No `oklch`, `color-mix`,
   `:has()`, CSS nesting, `text-wrap`, container queries, or
   `@starting-style`. The header of `src/index.css` lists what is allowed.
6. **Machine state wins over decoration.** Anything that controls the pump
   (Stop, cleaning steps) gets the largest target on screen and stays
   visible while the machine runs.
7. **Durations: "5 sec" in sentences, "5s" in tight spots** (labels,
   buttons, titles, readouts, preset summaries). A space in a narrow pill
   wraps or truncates the unit away from its number.
8. **Phone rules live only in the `max-width: 760px` and `640px` blocks** at
   the end of `src/index.css`. Do not change tablet layout to fix the phone.

## Tablet hierarchy

- Align the coffee name and muted roaster on one left edge. Put All Shots
  and the timestamp above the shot summary. Lead with actual dose, yield,
  time and ratio. Keep targets in the secondary row.
- Keep controls on `--control`, the deck on `--panel` and neutral selections
  on `--selected` with the shared `--edge`. System and manual dark mode
  share the same token values. See [tokens](docs/design/tokens.md) for light fallbacks.
- Use `ShotChart` for live pulls and saved shots. Label sustained pump
  targets in bar or mL/s when space permits. Leave measured lines solid
  and the ghost faint. A scale reading of zero requires a connected scale.

Run `npm run check:design` for the typography and theme checks in
`scripts/check-design.mjs`. Both lint and the test suite run this check.
Add a regression case in `tests/checkDesign.test.ts` for each new constraint.

## Before you ship UI

- Check 1280x800 and 402x874 with light and dark theme.
- Check the state with no data ("—"), the long name, and the error line.
- Run `npm run lint && npm run build && npm test`.
