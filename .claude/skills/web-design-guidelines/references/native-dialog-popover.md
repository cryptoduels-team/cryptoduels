# Native `<dialog>` and Popover API

> Fuente principal: MDN, web.dev "Popover and dialog", W3C APA Working Group (2025).
> Cross-ref: `accessibility` skill → WCAG ARIA depth, Radix Dialog patterns.

## Cuándo usar cada elemento

| Necesidad | Elemento | Notas |
|-----------|----------|-------|
| Modal con backdrop (confirmación, wallet, duel accept) | `<dialog>` + `showModal()` | Bloquea interacción con fondo, ESC cierra, foco atrapado |
| Panel lateral / notification no modal | `<dialog>` + `show()` | Fondo interaccionable, sin backdrop |
| Tooltip, menú contextual, dropdown (light-dismiss) | `popover="auto"` | Se cierra con clic fuera o ESC; en top layer; sin JS |
| Menú que requiere acción explícita para cerrar | `popover="manual"` | Light-dismiss desactivado; requiere botón de cierre |

**Regla CryptoDuels**: usar `<dialog showModal()>` para modales de wallet, confirmación de duelo y alerts. Para dropdowns y menús, Popover API o Radix (si ya está en el stack). NO usar `<div>` custom con z-index para ninguno de los dos.

## `<dialog>` — comportamiento nativo

```html
<!-- HTML puro -->
<dialog id="confirm-duel" aria-labelledby="dialog-title" aria-describedby="dialog-desc">
  <h2 id="dialog-title">Confirmar duelo</h2>
  <p id="dialog-desc">Entrada: 10 USDC. ¿Continuar?</p>
  <button autofocus type="button" id="btn-confirm">Aceptar</button>
  <button type="button" id="btn-cancel">Cancelar</button>
</dialog>
```

```ts
// Abrir modal
const dialog = document.getElementById('confirm-duel') as HTMLDialogElement
dialog.showModal()          // modal: backdrop + focus trap
// dialog.show()            // no-modal: sin backdrop

// Cerrar y devolver foco al trigger
dialog.close()
```

Comportamiento automático al usar `showModal()`:
- **Foco** → primer elemento focusable (o `autofocus`). Si no hay ninguno, al propio `<dialog>`.
- **ESC** → cierra y devuelve foco al trigger.
- **Top layer** → imposible que otro elemento quede encima (sin z-index battles).
- **Backdrop** → estilizable con `::backdrop`.

### Focus trap en `<dialog>`

El W3C APA Working Group (2025) determinó que el `<dialog>` nativo **no debe implementar un focus trap completo** — Tab puede salir hacia las funciones del navegador (abrir pestaña, cambiar settings). Esto es correcto y accesible. **Implementar un focus trap manual dentro de `<dialog>` es consejo obsoleto** para el elemento nativo.

Para shadcn/Radix Dialog, el trap lo gestiona Radix automáticamente — no tocar.

### `role="alertdialog"` para confirmaciones críticas

Usar cuando el dialog requiere acción del usuario antes de continuar (ej. confirmar depósito, aceptar duelo con importe).

```html
<dialog role="alertdialog" aria-labelledby="alert-title" aria-describedby="alert-msg">
  <h2 id="alert-title">Confirmar depósito</h2>
  <p id="alert-msg">Se transferirán 50 USDC al contrato.</p>
  <button autofocus>Confirmar</button>
  <button>Cancelar</button>
</dialog>
```

### Fondo inerte (accessibility)

Para que los screen readers no lean el contenido detrás del modal, usar el atributo `inert`:

```ts
// Al abrir modal
document.querySelector('#main-content')?.setAttribute('inert', '')
// Al cerrar modal
document.querySelector('#main-content')?.removeAttribute('inert')
```

Alternativa: `aria-hidden="true"` en el contenedor principal. El elemento `<dialog>` con `showModal()` ya excluye el fondo de la secuencia de foco del teclado, pero `inert` es más robusto para screen readers.

## Popover API

Disponible sin JS para casos simples:

```html
<!-- Trigger -->
<button popovertarget="game-menu">Opciones</button>

<!-- Popover (light-dismiss automático) -->
<div id="game-menu" popover>
  <button>Rendirse</button>
  <button>Historial</button>
</div>
```

Para contenido interactivo dentro de un popover:

```html
<div id="player-card" popover role="dialog" aria-label="Perfil del jugador">
  <p>Victorias: <strong>42</strong></p>
  <button>Ver historial completo</button>
</div>
```

`popover="auto"` en un `<dialog>` combina la semántica de diálogo no modal con el comportamiento de light-dismiss del popover.

## Soporte de navegadores

| Feature | Chrome | Edge | Firefox | Safari |
|---------|--------|------|---------|--------|
| `<dialog>` | 37+ | 79+ | 98+ | 15.4+ |
| `popover` API | 114+ | 114+ | 125+ | 17+ |
| `inert` | 102+ | 102+ | 112+ | 15.5+ |

Soporte global ~89% (caniuse, 2026) — Baseline 2024 "Newly Available" (aún no "Widely Available"). Producción-ready sin polyfill en proyectos con target moderno (Chrome/Edge 114+, Firefox 125+, Safari 17+); considerar fallback para Samsung Internet <23 o iOS <17.

## AI Slop traps — modales

| Anti-pattern | Fix |
|--------------|-----|
| `<div role="dialog">` + JS focus trap manual | `<dialog showModal()>` — el browser gestiona todo |
| `z-index: 9999` para modal | `<dialog>` va a top layer automáticamente |
| Cerrar modal sin devolver foco | `dialog.close()` devuelve foco al trigger automáticamente |
| `popover` para confirmación crítica | `<dialog showModal()>` — popover no bloquea la interacción |
