# Layout, spacing, and alignment

## Spacing scale

Use these values, nothing in between: **2, 4, 6, 8, 12, 16, 20, 28px**.
They cover every gap in `src/index.css`. Odd values (5px, 10px, 14px) exist
in older rules; do not copy them into new code.

| Use | Value |
| --- | --- |
| Between a label and its value | 6px (`.dial`), 8px (stacked metrics) |
| Between sibling controls in a row | 8px |
| Between a value and the control that acts on it | 12px (`.read__cup-row`) |
| Between columns of controls | 20px |
| Page side padding | `var(--gutter)` (16px) |
| Vertical band padding | `var(--band)` (16px) |
| After a settings group | 28px (`.group`) |
| Toolbar to a column header row | 8px (`.picks__top`, `.shots__filters`) |
| Toolbar to rows with no header row | 16px (`.beans__bar`, `.toolbar`) |

## Alignment rules

1. **A button beside a number is vertically centered on it**
   (`align-items: center`), never baseline aligned. Baseline alignment drops
   the button to the text's descender line (issue #2).
2. **Labels share a row; values share the next row.** The readout band
   (`.read`) is one grid: every label on row 1, every number on row 2,
   baseline to baseline. Add a readout as a `.read__cell` with
   `display: contents`, not a new flex box.
3. **Numbers align right in columns**, labels align left. `.field__in` is
   `text-align: right`.
4. **Settings rows are `.field`**: label left (`.field__label`), control
   right, 60px minimum height, hairline below. Do not build a custom row.
5. **A primary action sits at the bottom of its panel**, full width up to
   420px and centered (`.utility-readout__stop`). Its status (a timer)
   sits directly above it, not in a far corner (issue #4).
6. **Show nothing rather than a placeholder for something that is not
   running.** A timer with no timer is hidden, not "—s". Use "—" only for a
   value that exists but is unknown (no scale weight yet).

## List rhythm

Profiles (`.pick`), Shots (`.shot`), and Beans (`.bag__pick`) share one
row rhythm. A list that looks different from its neighbours reads as a
different kind of thing.

| Part | Rule |
| --- | --- |
| Row | `min-height: 60px`, the same minimum as `.field`: a 44px control plus 8px above and below (`.pick`, `.shot`). Hairline `--rule` below. |
| Row inset | 12px left. The column header, group bar, and row text start at the same x. |
| Trailing star | No right padding. The 44px `.pin` box already insets its 18px glyph 13px, which matches the 12px left inset. |
| Trailing action column | The last `--pick-cols` track is 84px: the "On" tag, 8px, the 44px `.pin`. The tag then sits as far from the spark as from the star. |
| Column header row | 32px, `.lbl` text, hairline `--rule` below (`.picks__cols`, `.shot--head`). Numeric headers align right over right-aligned values. |
| Group bar | `.groupbar`: 20px above, 8px below, padding 8px 12px. `.groupbar--plain` keeps that spacing and swaps the fill for a hairline. |
| Settings group header | `.group__h` is one height: 44px + 8px + rule (53px), label centered. A header with a button and one without line up across the two columns. |
| Toolbar | Search, buttons, and pills are 44px (`--hit`). Do not shrink the search to match a small counter beside it. |

Header and rows share one grid track list (`.picks__cols, .pick`), so
columns line up by construction. Never give the header its own layout.

```css
/* Correct: the bar sits closer to its rows than to the group above */
.groupbar { padding: 8px 12px; margin-top: 20px; margin-bottom: 8px; }

/* Incorrect: off-scale values; 4px below makes the bar touch its first row */
.groupbar { padding: 8px 10px; margin-top: 14px; margin-bottom: 4px; }
```

- The Profiles head is sticky with a fixed height, `--picks-head` (101px:
  band 16 + search 44 + gap 8 + header 32 + rule 1). `.groupbar` sticks
  at `--picks-head` minus `--band`. Change the variable in the same edit as
  anything inside `.picks__head`, or the group bars slide under the head.
- The profile spark (`ProfileSpark`) is centered in its row. Its line sits
  at the step value on a fixed 0 to 12 scale shared with `ProfileGraph`,
  so a low flow profile draws near the bottom edge. That is data, not
  misalignment. Do not rescale it per row.

## Sizing

- Minimum touch target 44px (`--hit`) in both directions. Use an
  invisible `::before` with negative inset to grow a small visual element
  (see `.alert--tap::before`).
- Full-width controls cap at 420px so they do not stretch across a tablet.
- Long names truncate with `.truncate` on one line. Never let a name push
  a control off screen.

## Breakpoints

Desktop-first. Only these exist, all at the end of `src/index.css`:

| Query | Meaning |
| --- | --- |
| `max-width: 1080px` | small landscape tablet: tighter top bar |
| `max-width: 1000px` | readout band drops to three columns |
| `max-width: 760px` | phone and portrait: status and alerts on row 1, tabs on row 2, panels stack |
| `max-width: 640px` | narrow phone: drop secondary columns, wrap row actions under the name |

```css
/* Correct: phone fix inside the phone block */
@media (max-width: 640px) {
  .bag__pick { flex: 1 1 100%; }
}

/* Incorrect: changes the tablet to fix the phone */
.bag__pick { flex: 1 1 100%; }
```

On phones: alerts never overlap the tab strip; a list row gives its name
the full width and moves actions to a second line; no horizontal page
scroll at 390px. At 640px a profile row drops its number columns, and the
spark moves under the name (`.pick .pick__shape { grid-area: 2 / 1; }`).
