> Source: GoogleChrome/modern-web-guidance — ui-behaviors/motion, forms/*
> Verified: 2026-11-11 (against the guide text; browser support NOT re-verified)

<!-- HARVESTED from GoogleChrome/modern-web-guidance (2026-11). Trust level: partially verified —
     motion and INP were read from the guide text; sanitize/SRI, forms and token claims came from
     a subagent survey. Validate against the upstream guide before acting on the unverified half. -->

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

## Validación diferida: `:user-invalid`

Origen: modern-web-guidance `forms/validate-input-after-interaction` y
`forms/required-field-feedback` (2026-11).

Un campo vacío al cargar la página **no es un error**: el usuario todavía no ha
hecho nada. `:invalid` se dispara igual y pinta de rojo un formulario recién
abierto.

- **Soporte**: Baseline desde 2023 (Chromium 119+, Safari 16.5+, Firefox 88+). Es
  suficientemente amplio para usarlo, pero no como única señal: `aria-invalid` sigue
  siendo el contrato, y `:user-invalid` la capa visual cuando existe.
- `:user-invalid` / `:user-valid` existen justo para eso: solo aplican tras una
  interacción real (o al intentar enviar). Es el selector que corresponde a
  "este campo tiene un problema que el usuario debe corregir".
- El estado ARIA no se actualiza solo: mantener `aria-invalid` sincronizado con el
  estado de validez, o el lector de pantalla contará otra cosa que la que se ve.
- Los mensajes de error van a **una** región `polite` compartida, no a una por
  campo: cinco campos mal rellenados no deben producir cinco anuncios
  consecutivos. Un retardo corto (~500 ms) evita el solapamiento.
- El `required` visible no basta: el mensaje debe explicar **qué** falta, no solo
  que falta.

En este repo se usan `aria-invalid` manuales en `AmountInput` y `RnsAddressInput`;
`:user-invalid` permitiría que el estado válido/inválido venga del propio campo en
vez de duplicarse en JS.
