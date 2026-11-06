---
name: sileo-toast-notifications
description: |-
  Sileo toast notification library for CryptoDuels React frontend.
  Physics-based toasts (spring + gooey SVG morphing), Toaster setup, toast types
  (success, error, warning, info, action, loading), promise-based toasts, CSS
  variable customization, positioning, and CryptoDuels use cases (duel result,
  tx status, connection state).
  Triggers on toast, notification, Sileo, alert, feedback, success,
  error message, user notification, Toaster.
trigger: "cuando se muestran notificaciones toast al usuario"
scope: frontend
auto_invoke:
  - "Showing toast notifications to users"
  - "Displaying duel results or transaction feedback"
  - "Setting up notification system in Next.js"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/*toast*"
    - "**/*notification*"
    - "**/*sileo*"
  priority: 55
  version: "0.1.6"
---

> Actualizado 2026-11-05: sileo **0.1.6** es el latest en npm (2026-10-13) y coincide con el pin del proyecto (`^0.1.6`); el frontmatter declaraba 0.1.5 [verified] https://registry.npmjs.org/sileo.

# sileo-toast-notifications

> Actualizado: 2026-09-28 — NPM v0.1.5 estable (sin releases nuevos). Actualizado metadata version a 0.1.5, corregido `version: 0.2.0` → `0.1.5`, documentado Toaster `theme="light"` del layout real, y alineado seccion 10 con wrapper notify.ts real (signatura `notify(title, opts)` con stack cap, no `notify.success()` por metodo). Se mantuvo Sonner como alternativa preferente (shadcn official, activamente mantenida, ~400% growth en 2026).

Physics-based toast notifications for React. Spring animations + gooey SVG morphing. Launched February 2026 — v0.1.5. Peer dep: React >=18. Runtime dep: `motion ^13.4.0`.

**Source:** [npm/sileo](https://registry.npmjs.org/sileo), [GitHub](https://github.com/hiaaryan/sileo) (1.6k ★), [Docs](https://sileo.aaryan.design/docs)

## 1. Setup

```bash
pnpm add sileo
```

Import CSS and Toaster in your root layout:

```tsx
// apps/web/app/layout.tsx
import { Toaster } from "sileo";
import "sileo/styles.css";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        <Toaster
          position="bottom-right"
          theme="light"
          options={{
            fill: "#171717",
            roundness: 16,
            duration: 5000,
          }}
        />
        {children}
      </body>
    </html>
  );
}
```

`<Toaster>` es un render target compatible con Server Components — colocarlo una vez en el root layout.

### `<Toaster>` props

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `position` | `SileoPosition` | `"top-right"` | Default toast position |
| `offset` | `number \| string \| { top?, right?, bottom?, left? }` | — | Distance from viewport edges |
| `options` | `Partial<SileoOptions>` | — | Defaults merged into every toast |
| `children` | `ReactNode` | — | App content to render alongside toasts |
| `roundness` | `number` | (via options) | Border radius in px (documented per-toast; can also set via Toaster options) |
| `theme` | `"light" \| "dark" \| "system"` | `"system"` | Sets text color contrast relative to fill. `"light"` produces light text, `"dark"` produces dark text. CryptoDuels uses `theme="light"` because toasts use dark fill (dark backgrounds with light text). |

Fuente: [sileo aaryan.design/docs/api/toaster](https://sileo.aaryan.design/docs/api/toaster) · Ejemplo real en el repo: `apps/web/app/layout.tsx` (path relativo a la raiz)

## 2. Basic Usage

```ts
import { sileo } from "sileo";

sileo.success({ title: "Duel won!" });
sileo.error({ title: "Transaction failed", description: "Insufficient USDC balance." });
sileo.warning({ title: "Low balance", description: "Deposit more USDC to keep dueling." });
sileo.info({ title: "Matchmaking", description: "Looking for an opponent..." });
```

Todos los metodos devuelven un `string` toast ID utilizable con `sileo.dismiss(id)`.

## 3. Promise-Based Toasts

Cycles through loading → success/error on a single toast instance:

```ts
import { sileo } from "sileo";

// Static messages
sileo.promise(withdrawTx(), {
  loading: { title: "Withdrawing USDC..." },
  success: { title: "Withdrawal confirmed" },
  error:   { title: "Withdrawal failed", description: "Try again." },
});

// Dynamic callbacks — receive resolved/rejected value
sileo.promise(approveUSDC(amount), {
  loading: { title: "Approving USDC..." },
  success: (tx) => ({ title: "Approved", description: `Tx: ${tx.hash.slice(0, 10)}...` }),
  error:   (err) => ({ title: "Approval failed", description: (err as Error).message }),
});

// action field: replaces success toast with an action button (NEW in docs)
sileo.promise(
  () => submitEntry(duelId),
  {
    loading: { title: "Entering duel..." },
    success: (res) => ({ title: "Entry confirmed", description: `Duel #${res.id}` }),
    error:   (err) => ({ title: "Entry failed", description: (err as Error).message }),
    action:  (res) => ({
      title: "Duel ready",
      button: { title: "Watch", onClick: () => openDuel(res.id) },
    }),
  },
);
```

`null` duration = sticky toast (no auto-dismiss).
The promise method returns the original promise, so you can further chain operations.

## 4. Action Toasts

```ts
sileo.action({
  title: "Entry fee deposited",
  description: "Your USDC is ready for duels.",
  button: {
    title: "View on explorer",
    onClick: () => window.open(`https://app.roninchain.com/tx/${txHash}`, "_blank"),
  },
});
```

## 5. Full API Reference

### Methods

| Method | Returns | Description |
|--------|---------|-------------|
| `sileo.success(options)` | `string` | Green success toast |
| `sileo.error(options)` | `string` | Red error toast |
| `sileo.warning(options)` | `string` | Amber warning toast |
| `sileo.info(options)` | `string` | Blue info toast |
| `sileo.action(options)` | `string` | Toast with action button |
| `sileo.show(options)` | `string` | Generic toast |
| `sileo.promise(promise, opts)` | `Promise` | Loading → success/error |
| `sileo.dismiss(id)` | `void` | Dismiss by ID |
| `sileo.clear(position?)` | `void` | Clear all or by position |

### `SileoOptions` (TypeScript)

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `title` | `string` | — | Toast heading |
| `description` | `ReactNode \| string` | — | Body content, supports JSX |
| `position` | `SileoPosition` | Toaster default | Per-toast position override |
| `duration` | `number \| null` | `6000` | Auto-dismiss ms; `null` = sticky |
| `icon` | `ReactNode \| null` | State icon | Custom icon; `null` hides it |
| `fill` | `string` | `"#FFFFFF"` | SVG background fill color |
| `styles` | `SileoStyles` | — | Class overrides per sub-element |
| `roundness` | `number` | `16` | Border radius in px (default: 16) |
| `autopilot` | `boolean \| { expand?: number; collapse?: number }` | `true` | Auto expand/collapse timing |
| `button` | `SileoButton` | — | Action button config |

```ts
type SileoPosition = "top-left" | "top-center" | "top-right" | "bottom-left" | "bottom-center" | "bottom-right";
type SileoState = "success" | "loading" | "error" | "warning" | "info" | "action";

interface SileoStyles { title?: string; description?: string; badge?: string; button?: string; }
interface SileoButton { title: string; onClick: () => void; }
interface SileoOptions {
  title?: string; description?: ReactNode | string; position?: SileoPosition;
  duration?: number | null; icon?: ReactNode | null; fill?: string;
  styles?: SileoStyles; roundness?: number;
  autopilot?: boolean | { expand?: number; collapse?: number }; button?: SileoButton;
}
```

### `SileoPromiseOptions<T>`

```ts
interface SileoPromiseOptions<T = unknown> {
  loading: SileoOptions;
  success: SileoOptions | ((data: T) => SileoOptions);
  error: SileoOptions | ((err: unknown) => SileoOptions);
  action?: SileoOptions | ((data: T) => SileoOptions);  // optional, replaces success toast
  position?: SileoPosition;
}
```

The optional `action` field replaces the success toast with an action state.
Source: [sileo aaryan.design/docs/api#sileepromiseoptions](https://sileo.aaryan.design/docs/api#sileepromiseoptions)

### Positioning

Six available positions: `top-left`, `top-center`, `top-right`, `bottom-left`, `bottom-center`, `bottom-right`.
CryptoDuels recommendation: `bottom-right` — keeps game area unobstructed.

## 6. Customization

### Fill Color

The `fill` prop sets the SVG background. Use `"#171717"` or `"black"` for dark toasts:

CryptoDuels uses dark fill with light text via `theme="light"` at the Toaster level:
```tsx
<Toaster
  position="bottom-right"
  theme="light"            // light text on dark background
  options={{
    fill: "#171717",        // dark toast background
    roundness: 16,
    duration: 5000,
  }}
/>
```

Per-toast override examples:
```ts
sileo.success({ title: "Duel won", fill: "#1a1a2e", styles: { badge: "bg-white/20!" } });
sileo.warning({ title: "Maintenance", duration: null }); // sticky
sileo.info({ title: "VRF pending", icon: <SpinnerIcon /> });
sileo.info({ title: "Matchmaking", duration: null, autopilot: false });
sileo.show({ title: "Loading VRF proof", type: "loading" });
sileo.clear("bottom-right");
sileo.success({ title: "Custom radius", roundness: 24 });
```

### Style Overrides

Use the `styles` prop to override classes on individual sub-elements. Tailwind's `!` modifier ensures specificity:

```ts
sileo.success({
  title: "Dark toast",
  fill: "black",
  styles: {
    title: "text-white!",
    description: "text-white/75!",
    badge: "bg-white/20!",
    button: "bg-white/10!",
  },
});
```

Available style keys: `title` ([data-sileo-title]), `description` ([data-sileo-description]), `badge` ([data-sileo-badge]), `button` ([data-sileo-button]).
Source: [sileo aaryan.design/docs/styling](https://sileo.aaryan.design/docs/styling)

### CSS Variables

Sileo exposes CSS custom properties configurable globally:

```css
:root {
  /* State colors (oklch) */
  --sileo-state-success: oklch(0.723 0.219 142.136);
  --sileo-state-loading: oklch(0.556 0 0);
  --sileo-state-error: oklch(0.637 0.237 25.331);
  --sileo-state-warning: oklch(0.795 0.184 86.047);
  --sileo-state-info: oklch(0.685 0.169 237.323);
  --sileo-state-action: oklch(0.623 0.214 259.815);

  /* Dimensions */
  --sileo-width: 350px;
  --sileo-height: 40px;

  /* Animation */
  --sileo-duration: 600ms;
}
```

CryptoDuels brand color override:

```css
:root {
  --sileo-state-success: oklch(0.7 0.2 200);
}
```

Source: [sileo aaryan.design/docs/styling#css-variables](https://sileo.aaryan.design/docs/styling#css-variables)

### Global Defaults

```tsx
<Toaster
  position="bottom-right"
  theme="light"
  options={{
    fill: "#171717",
    roundness: 16,
    duration: 5000,
    styles: {
      title: "text-white!",
      description: "text-white/75!",
    },
  }}
/>
```

### Autopilot

- `autopilot: false` — disables auto expand/collapse (hover to expand)
- `autopilot: { expand: ms, collapse: ms }` — custom timing per phase

### Roundness Performance

Higher `roundness` values increase the SVG blur radius for gooey morph effect, which is more expensive to render. Recommended value: `16` for balance between aesthetics and performance.

## 7. Accessibility

Sileo uses `aria-live="polite"` on viewport sections and respects `prefers-reduced-motion`:

1. **Inspect at runtime:** verify `aria-live="polite"` in rendered DOM. For user-action toasts (tx confirmations), consider a second `<Toaster>` with `aria-live="assertive"`.
2. **Sensitivity model:** user actions → `assertive`; background events → `polite`.
3. **Never sole UI:** toast is ephemeral. Duel result + tx status MUST persist in panel UI.
4. **2-line cap:** WCAG 1.4.4 — cap descriptions to ~2 lines. Use inline error for more content.
5. **Consider assertive Toaster:** for critical tx confirmations, add a second `<Toaster aria-live="assertive">` (not `polite`) so screen readers announce immediately.

## 8. Anti-Patterns

| Anti-Pattern | Why | Fix |
|---|---|---|
| Toast for irreversible actions | User may miss it | Use a modal/dialog for confirm-before-act |
| >3 toasts stacked at once | Overwhelming on small screens | Rate-limit emissions; consolidate related events |
| Toast for expected behavior | Noise degrades attention | Only toast on state _changes_, not polling ticks |
| No `duration: null` for critical alerts | Auto-dismissed while offline | Use sticky toast for persistent error states |
| Top-center during gameplay | Covers game area | Use `bottom-right` throughout the app |

## 9. Sileo vs Alternatives

| | Sileo | Sonner | React Hot Toast |
|---|---|---|---|
| Unique feature | SVG morphing + spring physics | shadcn/ui official, stacked | Battle-tested, minimal |
| Bundle size | ~motion dep | ~11KB | ~5KB |
| Promise support | Yes | Yes | Yes |
| Dark mode | CSS variables or `fill` | Automatic + `richColors` | Manual |
| CSS vars customization | Yes (`--sileo-*`) | No | No |
| Status | Pre-1.0, stable (v0.1.5) | **Community default** | Stable |
| Last npm release | 2026-02-22 | Active | Stable |

**Choose Sonner** when you need battle-tested, actively-maintained. ~400% growth in 2026, shadcn/ui standard for React 19 + shadcn.

## 10. Wrapper `notify()` (CryptoDuels)

Implementacion real en `apps/web/src/shared/lib/notify.ts`:

```ts
// apps/web/src/shared/lib/notify.ts
import { sileo } from "sileo";
import type { SileoOptions } from "sileo";

const MAX_TOASTS = 3;
const activeToastIds: string[] = [];

export function notify(title: string, options?: Omit<SileoOptions, "title">) {
  // Stack cap: dismiss the OLDEST toast when full.
  while (activeToastIds.length >= MAX_TOASTS) {
    const oldest = activeToastIds.shift();
    if (oldest) sileo.dismiss(oldest);
  }
  const id = sileo.show({ title, ...options });
  activeToastIds.push(id);
  return id;
}

export function notifyPromise<T>(
  loadingTitle: string,
  fn: () => Promise<T>,
  options?: { success: SileoOptions; error: SileoOptions },
) {
  return sileo.promise(fn, {
    loading: { title: loadingTitle, type: "loading" },
    success: options?.success ?? { title: "Completado" },
    error:   options?.error   ?? { title: "Error" },
  });
}

export function dismissToast(id: string) { sileo.dismiss(id); }
```

**Diferencias con el patron de ejemplo anterior:**
- Firma: `notify(title, opts)` (funcion simple, no `notify.success()` por metodo)
- Usa `sileo.show()` internamente (no los metodos shorthand `sileo.success()` etc.)
- Stack cap MAX=3 con FIFO dismiss del mas antiguo
- `notifyPromise()` acepta `(loadingTitle, fn, options)` — firma mas simple que `sileo.promise()` raw

**Reglas:** NUNCA importar `sileo` directamente en componentes. Solo `notify`. Permite migrar a Sonner cambiando un solo archivo.

## 11. CryptoDuels — Eventos criticos

| Dominio | Evento | Tipo |
|---------|--------|------|
| `wallet/` | `connected` | `info` |
| `wallet/` | `disconnected` | `warning` (sticky) |
| `wallet/` | `wrong-chain` | `error` (sticky) |
| `wallet/` | `deposit` pending → confirmed | `promise` |
| `wallet/` | `withdraw` pending → confirmed | `promise` |
| `lobby/` | `opponent-found` | `success` |
| `duels/` | `duel-resolved-won` | `success` |
| `duels/` | `duel-resolved-lost` | `error` (tono neutro) |
| `duels/` | `vrf-pending` | `info` (spinner icon) |
| `auth/` | `siwe-failed` | `error` |
| RPC/WS | `ws-disconnected` → `reconnected` | warning sticky → success |

## 12. Maintenance Status (verificado 2026-07-28)

**Estado: SEGUIMOS — wrapper abstraccion implementado.**

| Senal | Valor | Fuente |
|-------|-------|--------|
| Ultima release | v0.1.5 (22 feb 2026) | [npm/sileo](https://registry.npmjs.org/sileo), [GitHub releases](https://github.com/hiaaryan/sileo/releases) |
| Versión | 0.1.x (pre-1.0) | Sin estabilidad API garantizada |
| Maintainers | 1 (`hiaaryan`) | [GitHub contributors](https://github.com/hiaaryan/sileo/graphs/contributors) |
| Issues abiertos | 15 | [GitHub issues](https://github.com/hiaaryan/sileo/issues) |
| Last npm modify | 2026-02-22 | [npm time](https://registry.npmjs.org/sileo) |
| React 19 compat | peerDep `>=18` | Compatible |

**Feb 2026 reevaluado:** 5+ meses sin releases nuevos. Wrapper `lib/notify.ts` mitiga swap. Si v0.2.0 con breaking API emerge → migrar a Sonner. Sonner creció ~400% en 2026 y es el default para React 19 + shadcn.

**Alternativa preferente:** [Sonner](https://sonner.emilkowal.ski/) — shadcn/ui official, API similar (`toast.success`, `toast.promise`), stacked design, built-in ARIA.

## 13. Correction Summary

| # | Cambiado | Antiguo | Nuevo | Por que |
|---|----------|---------|-------|---------|
| 1 | `theme` prop en Toaster | Se documentaba como prop de Toaster | Eliminado — no existe en API (2026-07) | Docs oficiales no listaban `theme` prop; ver [docs/api/toaster](https://sileo.aaryan.design/docs/api/toaster) |
| 2 | `theme` prop en Toaster | Eliminado (corregido 2026-07) | Reagregado a tabla de props | Sileo añadió `theme` a la API post-2026-07: `light/dark/system`; ver [docs/api/toaster](https://sileo.aaryan.design/docs/api/toaster) |
| 3 | Swipe-to-dismiss | Se menccionaba en tabla de comparacion | Eliminado de skill | No se menciona en docs oficiales de sileo (ver [sileo.aaryan.design/docs](https://sileo.aaryan.design/docs)) |
| 4 | CSS Variables | NO existia | Seccion completa nueva | Seccion "CSS Variables" existe en docs/styling (ver [sileo aaryan.design/docs/styling#css-variables](https://sileo.aaryan.design/docs/styling#css-variables)) |
| 5 | `SileoPromiseOptions.action` | No se documentaba | Campo `action` opcional documentado | Se menciona en [docs/api#sileepromiseoptions](https://sileo.aaryan.design/docs/api) como campo opcional |
| 6 | Rich description | Sin ejemplo | Se agrega ejemplo de contenido rico con JSX | Seccion "Custom Description" existe en docs/styling (ver [sileo aaryan.design/docs/styling](https://sileo.aaryan.design/docs/styling)) |
| 7 | roundness performance | Sin advertencia | Nota de rendimiento SVG blur | Documentado en [docs/styling#roundness](https://sileo.aaryan.design/docs/styling#roundness) |
| 8 | ARIA live assertive | Sin mencion en section 7 | Nota de `<Toaster aria-live="assertive">` | Mejora de accesibilidad para tx confirmaciones criticas |
| 9 | Metadata version | `0.2.0` | `0.1.5` | Package.json pinna a `^0.1.5`; skill metadata debe coincidir |
| 10 | Toaster en layout.tsx | Ejemplo simplificado sin `theme`/`options` | Ejemplo real con `theme="light"`, `fill`, `duration` | Alineado con `apps/web/app/layout.tsx` real |
| 11 | Wrapper notify (seccion 10) | Patron `notify.success()` con tipos N/NBtn | Firma real `notify(title, opts)` con stack cap MAX=3 | Alineado con `apps/web/src/shared/lib/notify.ts` real |
| 12 | Fill Color (seccion 6) | Solo ejemplos per-toast | Seccion CryptoDuels `theme="light"` + per-toast examples | Documentado patron de configuracion real del layout |
| 13 | Reglas rules.yaml | `notify.ts`, `MAX`, `src/**`, `Toaster` genérico | `notify(`, `MAX_TOASTS`, `theme="light"`, dominio especifico | Reglas verificables alineadas con implementation real |

## 14. Reference Map

- Animation context: `framer-motion-game-animations`
- Wallet/tx flows: `frontend-web3`
- Official API docs: https://sileo.aaryan.design/docs/api
- Toaster docs: https://sileo.aaryan.design/docs/api/toaster
- Styling/CSS vars: https://sileo.aaryan.design/docs/styling
- GitHub: https://github.com/hiaaryan/sileo
- NPM: https://registry.npmjs.org/sileo