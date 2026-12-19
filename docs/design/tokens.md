# Tokens

Source: `:root` in `src/index.css`, redefined for dark under
`prefers-color-scheme: dark` and `[data-theme="dark"]`. Colors are stored as
bare HSL triples, so always wrap them: `hsl(var(--fg))`.

## Which color

```
Is it text?
 ├── Primary content, values, titles → --fg
 ├── Labels, units, hints, secondary lines → --muted
 ├── A link or the selected state of an outline control → --accent-text
 └── An error message → --danger
Is it a fill?
 ├── Page ground → --bg
 ├── Tablet deck and top bar → --panel (falls back to --bg)
 ├── Tablet controls → --control (falls back to --surface)
 ├── Neutral selected tabs → --selected with --edge
 ├── Sunken input, segmented track, disabled button → --surface
 ├── Quiet tag ground → --faint
 ├── The selected choice in a set, or a running machine control → --accent (text on it: --accent-fg)
 ├── In use (loaded on the machine) → --accent-text (`InUseBadge`), never the fill
 ├── Destructive or stop action, urgent alert → --danger (text: --accent-fg)
 └── Press or hover wash → var(--veil) / var(--veil-strong) (already rgba)
Is it a line?
 ├── Section rules, field dividers, control borders → --rule
 └── Quiet button border, hover border → --rule-strong
Is it a chart channel?
 └── --ch-pressure, --ch-flow, --ch-weight. Use these, not --danger/--accent,
     so the chart palette can change on its own.
     Line style says what the line is: solid = measured, dashed = planned
     pump target, solid at 45% opacity = the previous shot (ghost). Never
     dash or dot a measured line; dashes read as "planned".
```

- `--accent` is the fill; `--accent-text` is the text color. In dark mode
  they differ (`--accent-text` is lifted for 4.5:1 contrast). Never use
  `--accent` for text.
- `--warn` and `--ok` exist for state only (water low, confirmed). Never use
  them for decoration.
- Shadows: only `--shadow-btn`, only on a running `.mode--on`. Nothing else
  casts a shadow.

```css
/* Correct */
.utility-readout__stop { background: hsl(var(--danger)); color: hsl(var(--accent-fg)); }

/* Incorrect: raw hex, wrong in dark mode */
.utility-readout__stop { background: #ae321e; color: white; }
```

## Radius

`--radius-sm` 6px for small controls (tags, `.tare`, `.seg__b`, inputs).
`--radius-md` 8px for buttons, presets, mode buttons. `--radius-lg` 12px for
cards and dialogs. Nothing else.

## Type

- Geist (`--font-sans`) sets controls, labels and measurements. Apply
  `.num` to readings for tabular digits. Keep units beside their values.
- Allo (`--font-title`) sets coffee, profile and grinder names, section
  headings and dialog titles. Keep actions such as View all in Geist.
- Body is 14px. Labels are 13px on tablets and 11px on compact screens.
- Live readouts are 44px primary and 28px secondary on tablets.
  Utility timers use `clamp(48px, 7vw, 84px)`.
- Inputs are 16px (`.field__in`) so iOS does not zoom on focus.

## Layers

`--z-modal` (200) for `.scrim` dialogs. A full-screen takeover above dialogs
uses `calc(var(--z-modal) + 10)`. Do not invent other z-index values.
