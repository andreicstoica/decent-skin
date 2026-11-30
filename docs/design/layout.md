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
scroll at 390px.
