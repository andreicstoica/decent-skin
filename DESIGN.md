---
schema: design.md/v1
name: Cubby
modes: [light, dark]
browser_floor:
  chrome: 90
  safari: 14

primitives:
  gray:
    white: "0 0% 100%"
    subtle: "0 0% 96%"
    line-light: "0 0% 85%"
    line-strong-light: "0 0% 77%"
    muted-light: "0 0% 40%"
    ink-light: "0 0% 15%"
    ink-dark: "220 10% 95%"
    muted-dark: "220 6% 70%"
    line-strong-dark: "225 6% 28%"
    line-dark: "225 6% 19%"
    selected-dark: "225 7% 17%"
    control-dark: "225 8% 14%"
    sunken-dark: "225 9% 10%"
    panel-dark: "225 9% 8%"
    canvas-dark: "225 10% 6%"
  accent:
    fill: "235 100% 61%"
    hover-light: "235 66% 48%"
    hover-dark: "235 100% 64%"
    text-dark: "234 100% 74%"
  status:
    heat: "28 94% 54%"
    warm: "284 74% 62%"
    ember: "4 88% 56%"
    danger-light: "9 69% 45%"
    danger-dark: "9 76% 62%"
    warn-light: "42 96% 52%"
    warn-dark: "47 95% 58%"
    ok-light: "146 100% 33%"
    ok-dark: "146 72% 48%"

roles:
  color:
    surface-page:
      light: gray.white
      dark: gray.canvas-dark
    surface-sunken:
      light: gray.subtle
      dark: gray.sunken-dark
    surface-panel:
      light: gray.white
      dark: gray.panel-dark
    surface-control:
      light: gray.subtle
      dark: gray.control-dark
    surface-selected:
      light: gray.white
      dark: gray.selected-dark
    content-primary:
      light: gray.ink-light
      dark: gray.ink-dark
    content-secondary:
      light: gray.muted-light
      dark: gray.muted-dark
    content-on-accent:
      light: gray.white
      dark: gray.white
    content-on-warn:
      light: gray.ink-light
      dark: gray.ink-light
    border-default:
      light: gray.line-light
      dark: gray.line-dark
    border-strong:
      light: gray.line-strong-light
      dark: gray.line-strong-dark
    accent-fill:
      light: accent.fill
      dark: accent.fill
    accent-hover:
      light: accent.hover-light
      dark: accent.hover-dark
    accent-text:
      light: accent.fill
      dark: accent.text-dark
    status-warm:
      light: status.warm
      dark: status.warm
    status-heat:
      light: status.heat
      dark: status.heat
    status-ember:
      light: status.ember
      dark: status.ember
    status-danger:
      light: status.danger-light
      dark: status.danger-dark
    status-danger-fill:
      light: status.danger-light
      dark: status.danger-light
    status-warn:
      light: status.warn-light
      dark: status.warn-dark
    status-ok:
      light: status.ok-light
      dark: status.ok-dark
    chart-pressure:
      light: status.danger-light
      dark: status.danger-dark
    chart-flow:
      light: accent.fill
      dark: accent.text-dark
    chart-weight:
      light: status.ok-light
      dark: status.ok-dark

  effects:
    accent-tint:
      light: "rgba(56, 72, 255, 0.10)"
      dark: "rgba(123, 136, 255, 0.16)"
    wash-hover:
      light: "rgba(0, 0, 0, 0.04)"
      dark: "rgba(255, 255, 255, 0.05)"
    wash-press:
      light: "rgba(0, 0, 0, 0.07)"
      dark: "rgba(255, 255, 255, 0.09)"
    shadow-active:
      light: "0 2px 8px rgba(0, 0, 0, 0.12)"
      dark: "0 2px 10px rgba(0, 0, 0, 0.35)"
    elevation-edge:
      dark: "inset 0 0 0 1px rgb(255 255 255 / 0.085)"

  deprecated:
    bg:
      target: surface-page
      modes: [light, dark]
    surface:
      target: surface-sunken
      modes: [light, dark]
    faint:
      target: surface-control
      modes: [light, dark]
    panel:
      target: surface-panel
      modes: [dark]
    control:
      target: surface-control
      modes: [dark]
    selected:
      target: surface-selected
      modes: [dark]
    selected-text:
      target: content-primary
      modes: [dark]
    edge:
      target: elevation-edge
      modes: [dark]
    fg:
      target: content-primary
      modes: [light, dark]
    muted:
      target: content-secondary
      modes: [light, dark]
    rule:
      target: border-default
      modes: [light, dark]
    rule-strong:
      target: border-strong
      modes: [light, dark]
    accent:
      target: accent-fill
      modes: [light, dark]
    accent-fg:
      target: content-on-accent
      modes: [light, dark]
    danger:
      target: status-danger
      modes: [light, dark]
    warn:
      target: status-warn
      modes: [light, dark]
    ok:
      target: status-ok
      modes: [light, dark]
    ch-pressure:
      target: chart-pressure
      modes: [light, dark]
    ch-flow:
      target: chart-flow
      modes: [light, dark]
    ch-weight:
      target: chart-weight
      modes: [light, dark]
    veil:
      target: wash-hover
      modes: [light, dark]
    veil-strong:
      target: wash-press
      modes: [light, dark]
    shadow-btn:
      target: shadow-active
      modes: [light, dark]

  font:
    font-sans: '"Geist", ui-sans-serif, -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif'
    font-title: "Allo, var(--font-sans)"
    font-mono: '"Geist Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'

  text:
    text-xs: "11px"
    text-sm: "12px"
    text-ui: "13px"
    text-body: "14px"
    text-md: "16px"
    text-lg: "20px"
    text-readout-sm: "22px"
    text-readout: "44px"

  space:
    space-1: "2px"
    space-2: "4px"
    space-3: "6px"
    space-4: "8px"
    space-5: "12px"
    space-6: "16px"
    space-7: "20px"
    space-8: "28px"

  layout:
    rule-w: "1px"
    rule-w-retina: "0.5px"
    gutter: "16px"
    band: "16px"
    hit: "44px"
    sheet: "100%"
    z-modal: "200"

  radius:
    radius-xs: "4px"
    radius-sm: "6px"
    radius-md: "8px"
    radius-lg: "12px"

  motion:
    duration-press: "80ms"
    duration-ui: "160ms"
    duration-overlay: "180ms"
    ease-out: "cubic-bezier(0.23, 1, 0.32, 1)"
    ease-in-out: "cubic-bezier(0.77, 0, 0.175, 1)"
---

# Cubby Design System

Cubby is an instrument panel for a Decent espresso machine: calm, crisp, cobalt accent, hairline rules, 6–12px radii, tabular numerals, no decoration. Built for a landscape tablet (1280×800) at arm's length and a phone (~402px) via QR link.

**Generated theme:** `src/styles/tokens.css` (run `npm run ds:theme` after editing front matter).
**Deep-dive guides:** [tokens](docs/design/tokens.md) · [layout](docs/design/layout.md) · [controls](docs/design/controls.md) · [motion](docs/design/motion.md)

## Color Roles

All color roles store bare HSL triples; wrap them with `hsl(var(--role))`. Never write raw hex, `rgb()`, or `hsl()` literals outside `src/styles/tokens.css` (exceptions: `.scrim`, `.sleep*`, `QrModal.tsx`).

- **surface-page**: Main page, modal body, and light-mode active tab ground.
  - Use: `body`, `.modal`, `.tab--on` (light).
- **surface-sunken**: Recessed controls, inputs, tracks, and disabled buttons.
  - Use: `.field__in`, `.search`, `.seg`, `.modebar`, disabled `.btn`.
- **surface-panel**: Tablet deck and top bar ground.
  - Use: `.deck`, `.topbar`.
- **surface-control**: Borderless control surfaces on the Brew deck and quiet badge fills.
  - Use: `.brew .fav`, `.brew .step`, `.preset`, `.tag`, `.alert`.
- **surface-selected**: Neutral selected tab or segment fill.
  - Use: `.tab--on`, `.modebar__b--on`, `.settings .seg__b--on` (dark).
- **content-primary**: Primary text, headings, and live measurements.
  - Use: Body copy, `.row__title`, `.read__v`, headings.
- **content-secondary**: Secondary labels, units, hints, and metadata.
  - Use: `.lbl`, `.row__sub`, timestamps, placeholders.
- **content-on-accent**: Text and icons sitting on `--accent-fill` or `--status-danger-fill`.
  - Use: `.btn`, `.fav--on`, `.preset--on`, `.btn--danger`, `.alert--urgent`.
- **content-on-warn**: Dark text sitting on `--status-warn` fills in both light and dark modes.
  - Use: `.progress--low .progress__overlay`, `.alert--warn`.
- **border-default**: Hairline dividers, section rules, and resting control borders.
  - Use: `border-bottom` rules, `.field`, `.fav`, `.preset`, `.modal`.
- **border-strong**: Higher-contrast quiet button borders and hover borders.
  - Use: `.btn--quiet`, `.tab--on` ring, `.roaster__h`.
- **accent-fill** / **accent-hover**: Primary cobalt fill and pointer hover fill.
  - Use: Single primary `.btn`, applied `.fav--on`/`.preset--on`, running `.mode--on`.
  - Avoid: Using `--accent-fill` for text. It fails 4.5:1 contrast in dark mode; use `--accent-text`.
- **accent-text** / **accent-tint**: Accent text, focus outlines, and tinted badge container.
  - Use: Links, `InUseBadge` (`--accent-text` on `--accent-tint`), `.marked`, `.pin--on`, `:focus-visible` outlines.
- **status-danger** / **status-danger-fill**: Error text (`--status-danger`) and solid danger fills (`--status-danger-fill`, paired with `--content-on-accent`).
  - Use: `--status-danger` for `.err` text; `--status-danger-fill` for stop buttons, `.btn--danger`, `.alert--urgent`.
  - Avoid: White text on `--status-danger` in dark mode (fails 4.5:1 contrast; use `--status-danger-fill`).
- **status-warn** / **status-ok**: Machine state indicators only (low water, ready/confirmed).
- **status-warm**, **status-heat**, **status-ember**: All lit dots share one temperature color. Blue through 58°C, violet at 68°C, orange at 78°C and red at 92°C. Only the lit area depends on the target.
  - Use: `.meter--low`, `.status--ready`.
  - Avoid: Decorative color accents. Use `--content-secondary` or `--accent-text` instead.
- **chart-pressure** / **chart-flow** / **chart-weight**: Telemetry chart channels.
  - Use: `ShotChart`, `BrewGraph`, `ProfileSpark`, readout channel values.
  - Avoid: Using `--status-danger`/`--accent-fill`/`--status-ok` in charts; keep `--chart-*` independent.
- **wash-hover** / **wash-press**: Subtle hover and `:active` press washes.
  - Use: Pointer hover washes behind `@media (hover: hover) and (pointer: fine)` and `:active` press states on buttons, rows, and icon wells.
- **elevation-edge** / **shadow-active**: Dark-mode 1px inset hairline (`--elevation-edge`) and elevated active control shadow (`--shadow-active`).
  - Use: Dark-mode raised controls (`.back__well`) and active elevated segments (`.modebar__b--on`, `.preset--on`, `.bean-picker__pop`).
  - Avoid: Drop shadows on cards, modals, or resting buttons; use hairline `--border-default`.

## Type, Space, Radius & Motion

- **Fonts**: `--font-sans` (Geist) for UI, labels, and `.num` tabular digits; `--font-title` (Allo) only on shared title selectors in `src/index.css`; `--font-mono` for `.qr__url`.
- **Type scale**: `--text-xs` (11px), `--text-sm` (12px), `--text-ui` (13px), `--text-body` (14px), `--text-md` (16px, iOS input floor), `--text-lg` (20px), `--text-readout-sm` (22px), `--text-readout` (44px).
- **Spacing**: `--space-1` (2px) through `--space-8` (28px), plus `--gutter` (16px), `--band` (16px), and minimum touch target `--hit` (44px).
- **Radii**: `--radius-xs` (4px, badges/meters), `--radius-sm` (6px, tags/inputs), `--radius-md` (8px, buttons/presets), `--radius-lg` (12px, cards/modals).
- **Motion**: `--duration-press` (80ms), `--duration-ui` (160ms), `--duration-overlay` (180ms) with `--ease-out` or `--ease-in-out`. Animate only `transform` and `opacity`; never `transition: all`.

## Components

Reusable design-system primitives live in:

- `src/components/ui`

Every component in this folder has a sibling `<name>.meta.ts` file describing when not to use it, numeric limits, and canonical examples.

## Core Constraints

1. **Browser floor is Chrome 90 / Safari 14.** No `oklch()`, `color-mix()`, `:has()`, CSS nesting, `text-wrap`, `@container`, `@starting-style`, or `light-dark()`.
2. **Touch targets ≥ 44px (`--hit`)** for wet-hand tablet use.
3. **Borderless control surfaces.** Buttons, chips, pills, tabs, and segmented tracks use flat `--surface-control` / `--accent-fill` fills without visible `border` outlines.
4. **Circular inline separators & unified baselines.** Inline metadata separators use a quiet circular bullet `•` (`--border-strong` / softer than surrounding text, never Geist's square middle dot `·`), and sibling text on one baseline shares one font size.
5. **Uniform amount + unit typography.** Units sit right after the number with one space, at the **same font size** (`font-size: inherit`), regular weight (`400`), and `--content-secondary` color via `.unit` (e.g. `18.0 g`, `36.4 g`, `28.0 s`) — never shrunk in `<small>` or omitted from values.
3. **Machine state wins over decoration.** Pump stop controls stay largest and visible while running.
4. **Durations:** `"5 sec"` in sentences, `"5s"` in tight labels/pills/readouts.
5. **Phone overrides** live only in the `max-width: 760px` and `640px` blocks at the end of `src/index.css`.

## Before Shipping UI

- Check 1280×800 and 402×874 in both light and dark themes, plus empty (`"—"`), long-name, and error states.
- Run `npm run lint && npm run build && npm test`.
