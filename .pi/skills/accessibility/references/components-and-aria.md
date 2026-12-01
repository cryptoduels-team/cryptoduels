### shadcn/ui v4: Base UI default + Radix fallback

shadcn/ui v4 (Aug 2026+) usa **Base UI** como motor de componentes default (era Radix UI antes de v4).
Base UI expone la misma semantica WAI-ARIA pero con implementación propia — el nivel de accesibilidad
es equivalente siempre que se usen los props `aria-*` correctamente.

**Excepciones donde Radix sigue siendo default en shadcn v4**:
- **Dialog/AlertDialog/Select**: Radix (mejor focus trapping, mejor AT support)
- **DropdownMenu/Tabs**: Radix (más probado con AT)
- **Toast**: Base UI (añadido en v4.14.1)
- **Questionnaire**: Base UI (añadido en v4.19.0) — multi-step form con keyboard nav nativa

**Responsabilidad del desarrollador** (Base UI / Radix NO cubren): `aria-label` / `aria-labelledby`, HTML semántico, orden de lectura lógico, error messages y validation states. Ver [A11Y-PATTERNS.md#modal-focus-trap](references/A11Y-PATTERNS.md#modal-focus-trap) para el patrón completo.

#### Bug activo: focus-visible ring shadcn por defecto falla contraste

shadcn usa `focus-visible:ring-1 ring-ring/50` en sus temas por defecto. Esto falla el ratio 3:1
de contraste non-text (WCAG 1.4.11). **Fijar en `globals.css`**:

```css
:focus-visible {
  @apply ring-2 ring-primary ring-offset-2 ring-offset-background outline-hidden;
}
```

#### Bug conocido: Radix Select + portaled layout (issue #10074, marzo 2026)

`SelectContent` usa Portal → `aria-hidden` se aplica a todo el árbol DOM incluyendo el
`SelectTrigger` antes de que el foco se mueva. Viola WAI-ARIA spec.

**Workaround**: si el flujo lo permite, usar `DropdownMenu` con `modal={false}` en lugar de
`Select`. `DropdownMenu` expone `modal` prop; `Select` no tiene escape hatch aún. Afecta
especialmente a Select dentro de layouts complejos (dentro de Dialog, etc.).

**Estado Radix**: la velocidad de actualización bajó tras la adquisición por WorkOS (mid-2026).
No esperar fix rápido — planificar workarounds propios para componentes afectados.

#### Combobox shadcn: 3 fallos WCAG 4.1.2 en composición default

shadcn Combobox = Popover + Command. La composición default del docs carece de:
- `aria-haspopup="listbox"` en el trigger
- `aria-expanded` que alterne al abrir/cerrar
- `aria-controls` que enlace trigger con listbox

Añadir estos tres manualmente siempre que se use el patrón Combobox.

### shadcn/ui Questionnaire (v4.19.0) — a11y para formularios multi-paso

El componente `Questionnaire` añadido en shadcn v4.19.0 es un form multi-step con keyboard navigation
nativa. Para a11y:

- **Step indicator**: debe tener `role="tablist"` con cada step como `role="tab"` y
  `aria-selected` — los screen readers navegan por steps como landmarks.
- **Progress**: usar `aria-valuenow` / `aria-valuemin` / `aria-valuemax` o `aria-current="step"`
  en el step actual.
- **Validation**: errores en cada step se deben anunciar con `aria-live="assertive"` y foco
  automático al primer campo inválido (WCAG 3.3.1).
- **Keyboard**: Tab/Shift+Tab navegan dentro del step activo; Enter/Space avanzan step.
  Escape cancela sin guardar.
- **WCAG 3.3.7 (Redundant Entry)**: Questionnaire pre-rellena respuestas de steps anteriores
  cuando se edita un paso — cumple esta nueva de WCAG 2.2.

Source: [shadcn/ui v4.19.0 release](https://github.com/shadcn-ui/ui/releases/tag/shadcn%404.19.0)

### Phosphor Icons — reglas de uso

Ver patrones completos en [A11Y-PATTERNS.md](references/A11Y-PATTERNS.md#phosphor-icons).

**Phosphor Icons v2.1.8+ deprecation — usar `*Icon` suffix**:

Phosphor Icons v2.1.8+ deprecates component names without the `Icon` suffix (e.g. `Search` → `SearchIcon`).
All components now require the `Icon` suffix:

```tsx
// BEFORE (deprecated in v2.1.8+, will break in v3)
import { Search, Trophy } from '@phosphor-icons/react'

// AFTER (v2.1.8+ stable, required for v3 migration)
import { SearchIcon, TrophyIcon } from '@phosphor-icons/react'
```

**Impacto a11y**: Los imports sin `Icon` suffix siguen funcionando temporalmente pero generan
warnings de consola. En v3 (cuando se lance) los imports cortos seran eliminados completamente,
lo que causaria build failures y iconos rotos (sin `aria-hidden` ni `aria-label`).

Regla rápida:
- Icono decorativo (junto a texto): `aria-hidden="true"`
- Icono funcional (único contenido del botón): `aria-label` en el `<button>` + `aria-hidden="true"` en el icono
- Icono con texto `sr-only`: patrón alternativo equivalente

### ARIA 1.3 — adopción selectiva

Default: ARIA 1.2 en todo código de producción. Adoptar 1.3 solo cuando AT support verificado.
Estado: **W3C Working Draft publicado 4 Jun 2026** (no solo Editor's Draft — el estatuto formal
cambió). Source: https://www.w3.org/TR/wai-aria-1.3/

Cambios relevantes del Working Draft:

- **API `ariaNotify` (nueva)**: WCG ya la lista como técnica SUFFICIENT **ARIA27** "Using
  ariaNotify to convey the status of a progress bar" para **SC 4.1.3 Status Messages (AA)**.
  CryptoDuels: los live regions de duelo/VRF (matchmaking, countdown, resultado) son el caso de
  uso directo cuando el AT soporte la API.
  Source: https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html
- **Roles `sectionheader` / `sectionfooter`**: nuevos en 1.3 (semántica de header/footer a nivel
  de sección). axe-core 4.13.0 / 4.14.0 ya los reconoce.
  Source: https://github.com/dequelabs/axe-core/releases/tag/v4.13.0
- **`aria-hidden="true"` prohibido en el document root**: no ocultar el documento completo a AT.
- **`aria-hidden="false"` → sinónimo de `undefined`**: el elemento se expone a AT igual que sin el
  atributo. Nunca escribir `aria-hidden={false}` para "forzar" visibilidad — omitir el atributo
  (YAGNI; y evita el prop-bool que el React Compiler de CryptoDuels trata como estado memoizable).
  Source: https://www.w3.org/TR/wai-aria-1.3/
- **`aria-errormessage`** → pasa a IDREF list (multi-valued, antes single IDREF).
  Source: https://w3c.github.io/aria/#1802
- **`role="presentation"` vs `role="generic"`** → diferenciacion de AT exposure:
  `presentation` = no expuesto a AT, `generic` = expuesto con semantica genérica.
  Source: https://w3c.github.io/aria/#1959
- **`aria-atomic`**: el WD NO elimina su default — la claim "ya no tiene default" no aparece en el
  spec (corregido en v2.5). Declararlo explícito en live regions sigue siendo **buena práctica**
  de predicibilidad, no un requisito nuevo.

> **Aclaración (error corregido en v2.5)**: "Name From" (§5.2.8) **no** es un atributo nuevo que
> reemplace `aria-label`/`aria-labelledby`. Es una característica del **role model** de cada rol
> (valores `author`, `contents`, `prohibited`) que describe de dónde puede derivarse el nombre
> accesible. No existe migración `nameFrom` que planificar ni regla de "no mezclar".
> Source: https://www.w3.org/TR/wai-aria-1.3/#namefrom

**`ARIANotifyMixin` (nuevo en 1.3)**: IDL mixin que se aplica a `Element`, `Document` y `ShadowRoot`.
  Proporciona `ariaNotify(announcement, options)` con `AriaNotifyPriority` (`normal` | `high`) y
  `AriaNotificationOptions`. Integrada con **Permissions Policy** para control del navegador sobre
  cuándo las notificaciones de accesibilidad se ejecutan sin bloqueo. Source: [ARIA 1.3 §10.2](https://w3c.github.io/aria/#ARIANotifyMixin)

**CryptoDuels impact**: cambios de estado en live regions trigger por el usuario (ej: click en
  "confirmar apuesta") pueden ser ignorados por el UA. `ariaNotify()` es la vía futura para forzar
  announcement sin depender de heurísticas de live regions — monitorizar soporte real en AT antes
  de adoptar en producción.

Adopción activa:

| ARIA 1.3 | Adoptar ahora? | Caso CryptoDuels |
|----------|----------------|-----------------|
| `aria-description` | Sí — fallback graceful | Contexto en botones deposit/withdraw |
| `aria-braillelabel` | Sí — solo braille reader | "+5 USDC" compacto en braille |
| `aria-brailleDescription` | Sí — solo braille reader | Descripcion extendida en flujos deposit/withdraw |
| `aria-details` (multiple IDREFs) | Sí — amplio soporte | Enlazar reglas + historial a resultado |
| `aria-level` (1-6, restringido) | Opcional | Niveles de nested game instructions |
| `role="mark"` | Opcional | Highlight movimiento ganador |
| `aria-actions` | No en producción | Ojo: axe-core 4.14.0 **ya lo valida**, así que CI no lo marcará como inválido aunque el AT support siga siendo residual (Safari TP). Fuente: https://github.com/dequelabs/axe-core/releases/tag/v4.14.0 |
| `ariaNotify` / `ARIANotifyMixin` | No aún | Técnica ARIA27 sufficient sobre el papel; esperar soporte real en AT — **axe-core 4.14.0 NO la valida aún**; no esperar en 4.15.x |

Reglas:
- Nunca reemplazar `aria-describedby` con `aria-description` — usar ambos (aditivo).
- `role="presentation"` ≠ `role="generic"` — `presentation` no expone a AT, `generic` si expone semantica genérica.
- `aria-errormessage` puede listar multiples IDs separados por espacio (IDREF list).
- Declarar `aria-atomic` explícito en live regions: buena práctica, no requisito de ARIA 1.3.
- No hay atributo `nameFrom` que adoptar — es una característica del role model, no del markup.

---

### Playwright 1.65 — features a11y-testing

Playwright 1.65.0 (package.json del repo: `"@playwright/test": "1.65.0"` — pin exacto). Cambios
relevantes para a11y e2e:

| Feature | Utilidad a11y | Uso en CryptoDuels |
|---------|--------------|--------------------|
| **Accessible names sin texto no renderizado (1.65.0)** | Texto no asignado a un slot o dentro de `<details>` cerrado sale del name y de los aria snapshots | Rompe `getByRole('button', { name })` sobre acordeones FAQ/reglas plegados — nombrar el trigger con texto propio |
| **AbortSignal** | Timeout-safe para `page.waitFor*` — previene hangs infinitos si el AT no responde | `page.waitForSelector(..., { signal: AbortSignal.timeout(5000) })` en e2e de WCAG |
| **isolated retries** | Cada assertion retry en su propio contexto — previene cascada de fallos | Estabiliza `accessibility.spec.ts` al reintentar solo assertions a11y específicas |
| **`locator.isVisible()` / `toBeVisible()`** | Verifica que el elemento sea visible y accesible al AT/usuario antes de interactuar | Pre-condición antes de `click()` en elementos focusable — `await expect(loc).toBeVisible()` |
| **`waitForFunction`** | Evalua funciones arbitrarias en el navegador — útil para verificar AT state | `page.waitForFunction(() => document.activeElement?.getAttribute('aria-expanded') === 'true')` |
| **aria traces** | Captura el accessibility tree en screenshots/traces para debugging | `trace: 'on-first-failure'` en config — debugging de `role="status"` announcements |
| **`scroll: 'none'` (opción de `page.goto`)** | Deshabilita scroll programático en navigation — útil para tests de focus | `page.goto(url, { scroll: false })` al entrar en game flows para verificar focus immediately |
| **WebP screenshots** | Capturas optimizadas — menos overhead en CI | Aceptado en CI report de e2e a11y (diferencia visual conservada) |

**Patrón recomendado para a11y e2e con Playwright 1.65**:

```ts
// accessibility.spec.ts — patrón Playwright 1.65
import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

test('landing — WCAG 2.2 AA', async ({ page }) => {
  // scroll:none: no auto-scroll, verifica foco inmediatamente
  await page.goto('/', { scroll: false })
  // visibilidad antes de interactuar (locator.visible / expect toBeVisible)
  const primaryBtn = page.locator('role=button[name="Depositar USDC"]').first()
  await expect(primaryBtn).toBeVisible()
  // Axe scan con reducedMotion (ya documentado)
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(results.violations).toEqual([])
})
```

Source: [Playwright 1.65.0 release](https://github.com/microsoft/playwright/releases/tag/v1.65.0) + repo patterns en `.pi/skills/playwright-best-practices/references/`.

> **Nota (v2.8)**: el cambio de 1.65.0 sobre texto no renderizado es la causa más probable de un
> spec que “deja de encontrar” un botón tras el bump sin que el markup haya cambiado: el nombre
> accesible perdió la parte que vivía en un `<details>` cerrado o en un slot sin asignar.
> Source: https://github.com/microsoft/playwright/releases/tag/v1.65.0

> **Nota (v2.7)**: la regla `label-content-name-mismatch` de axe-core 4.14.0 puede detectar
> falsos positivos en labels de formularios que combinan iconos Phosphor + texto en es-ES.
> El checker compara el nombre accesible calculado vs el contenido visual; cuando un
> `<label>` contiene un icono decorativo con `aria-hidden` dentro de un texto en español,
> el nombre puede no coincidir exactamente con el contenido visible. Patrón recomendado:
> usar `aria-label` o `aria-labelledby` explícito en el `<label>` para asegurar
> coincidencia. Source: https://github.com/dequelabs/axe-core/releases/tag/v4.14.0

> **Nota**: Las features `AbortSignal`, `isolated retries`, `waitForFunction`, `aria traces`, y
> `scroll:none` están documentadas en detalle en la skill `playwright-best-practices`
> (`.pi/skills/playwright-best-practices/references/`). Esta sección las resume solo para las
> que tienen impacto directo en a11y testing.

---
