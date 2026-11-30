# Motion

Cubby is a tool used many times a day. Motion confirms a press or eases an
overlay in; it never decorates.

## Rules

1. **Press feedback on every pressable control:** `transform: scale(0.97)`
   on `:active` (`.btn` uses 0.98). The tablet has no hover, so the press is
   the only feedback.
2. **Easing tokens only:** `--ease-out` for enter, press, and color;
   `--ease-in-out` for something moving on screen. Never `ease-in`, never
   `linear` except for a constant progress bar.
3. **Durations:** `--duration-ui` (160ms) for color and border; 80ms for the
   press transform; 180ms for an overlay or dialog entrance. Nothing over
   300ms.
4. **Transition named properties**, never `transition: all`.
5. **Animate only `transform` and `opacity`.** Never animate height, width,
   padding, or margin.
   The Brew takeover follows this: the top bar and deck snap their height,
   fade 160ms, and the takeover content fades in with `takeoverIn` (160ms
   opacity). It runs at the start of every shot, as the live chart starts.
6. **Enter from `scale(0.97)` plus `opacity: 0`**, never from `scale(0)`.
   Dialogs and takeovers stay centered (`transform-origin: center`).
7. **No animation on live values.** Readouts update every 100ms; tweening
   them makes the numbers lie about the machine.
8. **Hover styles go behind `@media (hover: hover) and (pointer: fine)`.**
   On touch, a tap triggers a sticky hover.
9. **Add every new animated class to the `prefers-reduced-motion` block**
   in `src/index.css` (or the file's own block), with `transition: none`
   and `transform: none` on `:active`.

```css
/* Correct */
.preset { transition: background-color var(--duration-ui) var(--ease-out), transform 80ms var(--ease-out); }
.preset:active:not([disabled]) { transform: scale(0.97); }

/* Incorrect */
.preset { transition: all 300ms ease-in; }
```
