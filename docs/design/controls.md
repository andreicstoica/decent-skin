# Controls

Every class below exists in `src/index.css` unless a file is named. An
unlisted variant is a bug, not an option.

## Which control

```
Does it stop or change the machine right now (Stop, start a cycle)?
 ├── Yes → .mode (cycle grid) or the panel's stop button; see "Machine actions"
 └── No
      ├── Enable a Settings preference → Toggle (native checkbox with role="switch")
      ├── Pick one of 2 to 4 short options (heater, theme) → .seg
      ├── Pick one of 2 to 4 saved recipes with a summary line → PresetCard (.preset)
      ├── Load a favorite profile → .fav
      ├── Adjust a utility setting with fixed limits → NumberSlider
      ├── Nudge a number (dose, grind, temp) → Stepper / NumberStepper
      ├── Type a number in settings → .field__in inside a .field row
      ├── Show a status, not clickable → .tag
      └── Any other action → .btn
```

## States

One look per meaning. A button that is on uses the cobalt fill. A list row that is loaded uses the badge.

| State | Meaning | Look |
| --- | --- | --- |
| In use | Loaded on the machine, when it is not a button (profile, bean, grinder, profile dialog) | `InUseBadge`: accent text on tablets, outlined on compact screens. |
| Selected | The option you are browsing, or the favorite or preset that is applied | Accent fill, accent-fg text: `.seg__b--on`, `.chip--on`, `.pill--on`, `.fav--on`, `.preset--on`. |
| Current | The page or mode pane you are looking at | Quiet: foreground text on the page background, hairline ring (`.tab--on`, `.modebar__b--on`). |
| Running | The machine is doing this now | Accent fill. `.mode--on` also gets `--shadow-btn`. `.modebar__b--run` is the fill without a shadow. |
| Marked | A flag, not a machine load and not a choice in a set (pinned star, preferred device, frozen bag, enabled schedule) | Accent text only (`.marked`, `.pin--on`). No pill, no fill. |
| Hover | Pointer over something you can activate | `--veil` or `--veil-strong`. Not on an in-use or selected control. |
| Pressed | The moment of a tap | `--veil-strong`. |
| Disabled | Cannot be used | Muted, faded, default cursor. An in-use control stays at full strength so the load is still visible. |

## Button (`.btn`)

Variants: base, `.btn--quiet`, `.btn--danger`. Size: `.btn--compact`.
Nothing else exists. (`.btn--stop` is dead CSS; do not use it.)

- `.btn--quiet` is the default for secondary actions: Cancel, Mark cleaned,
  Skip, Restore. Most buttons are quiet.
- `.btn--danger` is for stopping the machine or a destructive action.
- Base `.btn` (cobalt fill) is the single next step on a screen. One per
  view; two fills means the screen has no hierarchy.
- `.btn--compact` keeps the 44px height and only tightens padding and type.

```
Does it stop the machine or delete data?
 ├── Yes → .btn .btn--danger
 └── No
      ├── Is it the one next step on this screen? → .btn
      └── Default → .btn .btn--quiet
```

```tsx
// Correct (src/components/CleaningWizard.tsx)
<button type="button" className="btn btn--quiet" onClick={advance}>Skip</button>

// Incorrect: a one-off class that copies .btn
<button type="button" className="clean-btn clean-btn--ghost">Skip</button>
```

## Segmented control (`.seg` / `.seg__b`)

Use for 2 to 4 mutually exclusive short options. Use `PresetCard` instead
when each option needs a summary line. Mark the selected button with
`.seg__b--on` and `aria-pressed`, and label the group with `role="group"`
and `aria-labelledby`. See `OnOff` in `src/components/DrinkPanels.tsx`.

## Preset (`PresetCard`, `.preset`)

Use for saved recipes (steam size, cup size, flush length). `.preset--on`
is the applied one. Disable all presets while the machine runs that mode.

## Stepper (`src/components/Stepper.tsx`)

`Stepper` for display with − / value / +; `NumberStepper` when it commits a
number. A hold repeats after 400ms and every 60ms thereafter. Tapping the value opens `NumberPadModal`. Steppers stay − value +
on one row on the tablet; the phone block stacks them.

## Tag (`.tag`)

Status only, never clickable: `.tag--quiet` (low), `.tag--urgent` (due,
refill), `.tag--on`. A clickable alert in the top bar is `.alert--tap`.

## In use (`InUseBadge`)

Use for the loaded profile, bean, grinder and profile dialog. Device rows
already show connection status. Keep the 18px label unboxed on tablets. A favorite
or a steam, water, or flush preset is a button: the applied one is
`.fav--on` or `.preset--on` (cobalt fill), not this badge.
Do not restyle one call site.

## Field row (`.field`)

Settings and forms. Label column: `.row__title` plus optional
`.field__unit`; a hint goes in `.row__sub` below. Number input:
`.field__in` (16px, right aligned, commits on blur or Enter).

## Machine actions

- The stop control is the largest target on its panel and uses `--danger`.
- Keep Stop available until the machine reports idle, even if a local
  timer reached zero (`UtilityReadout` shows "Waiting for machine to
  stop…").
- Steam that ends on time does not purge. The DE1 reports `puffing` and waits
  for a second stop, so show "Purge wand" and never send it automatically: the
  wand may still be in milk. `pouringDone` is the purge.
- The top bar gives the group head and steam heater a row each (`HeatStatus`),
  visible from every tab. Rejected: one line with both (no sense of progress)
  and large readings in the Steam pane (pushes the controls down, unseen from
  other tabs).
- Opening the Steam pane never switches the steam heater on. When it is off,
  offer "Turn on steam heater".
- A running mode (espresso, steam, hot water, flush) takes over the Brew
  screen: the top bar and the deck (mode bar, presets, dials) hide, and
  only live values and Stop remain. Idle panes show settings only, never an
  empty readout.
- The skin cannot start espresso (the group head controller owns it). Say
  "Press the espresso button on the group head", never show a Start button
  for espresso.
- A flow that drives the pump (the cleaning wizard) is a full-screen
  takeover on a solid `--bg`, with Cancel on every step and a manual Skip
  when the machine is idle.

## Slider (`src/components/NumberSlider.tsx`)

Steam, hot water, flush and bounded Settings values use native range inputs.
Keep the label and current value on one baseline with the unit beside the
number. Supply `unit` separately so the range has an accessible unit. Use
`zeroLabel="Off"` only when zero disables the feature.
Show the current value and both limits, with a 44px input hit area. Keep
the existing range and step. Preview while dragging; commit on release,
keyboard release, or blur, and disable while saving. Cancelled gestures
discard the draft. Unknown values show “—” and disable the slider.

## Update actions (`src/components/UpdateRow.tsx`)

Keep each update action, description and live result inside the same field
row. Feedback spans the full row below its controls and wraps long source
errors. On phones the controls sit below the label. Keep app, skin and
plugin results separate, including permission refusals and partial failures.
Keep labels stable while checking, reserve one line for feedback, and guard
`aria-disabled` actions without removing keyboard focus. Keyboard activation
has no press animation; pointer presses retain the shared button feedback.
