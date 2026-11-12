# Motion, flashing and forms — the four rules that get missed

Source: GoogleChrome/modern-web-guidance, `ui-behaviors/motion` and `forms/ime-safe-enter-submit` (2026-11).

- **WCAG 2.2.2 Pause, Stop, Hide.** Any moving, blinking or auto-scrolling
  content that starts on its own, lasts more than 5 s and sits next to other
  content needs a **visible control** (a real `<button>`, keyboard reachable).
  `prefers-reduced-motion` **does not replace it**: a user who never turned that
  setting on still needs to stop the motion. If the label toggles
  "Pause"/"Play", do **not** also set `aria-pressed` — screen readers then
  announce a pressed "Play" button.
- **WCAG 2.3.1 Three Flashes.** Nothing flashes more than three times in any
  one-second period. This applies whatever the motion preference is, so never
  put flashing content inside `@media (prefers-reduced-motion: no-preference)`.
  Directly relevant to win/lose effects in the game UI.
- **Keep the final state.** When motion is disabled or skipped, the element must
  still end in its final state: never leave content at `opacity: 0`, and never
  leave focus or selection indicators hidden.
- **`clip-path` and `mask-image` clip the element's own focus outline.** If the
  clipped element is focusable (a scroll container with `tabindex="0"`), draw the
  focus indicator on a parent that is not clipped or masked.
- **IME-safe Enter.** A form must not submit on Enter while an input method
  editor is composing: check `event.isComposing` (or `keyCode === 229`) before
  acting on `keydown`. Breaks silently for CJK/diacritic users otherwise.
