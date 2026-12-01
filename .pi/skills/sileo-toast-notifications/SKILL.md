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

> Actualizado 2026-11-16: **v0.1.6** es el latest en npm (publicado 2026-10-13) y ya hay release notes públicas — antes se creía que no existían. Corregidas: dep runtime (`motion ^12.34.0`, no `^13.4.0`), montaje real (`LazyToaster` en `(interactive)/layout.tsx`, no `Toaster` en `app/layout.tsx`), wrapper real (`toast.*` en `src/shared/lib/toast.ts`, no `notify()` en `notify.ts`), prop `type` de `SileoOptions` (faltaba) y el consejo de `aria-live="assertive"` (no es una prop: está hardcodeado a `polite`).

# sileo-toast-notifications

Physics-based toast notifications for React. Spring animations + gooey SVG morphing. Released February 2026; latest **0.1.6** (2026-10-13). Peer deps: `react`/`react-dom` `>=18`. Runtime dep: `motion ^12.34.0` (resuelto a 12.43.0 en `pnpm-lock.yaml`).

**Source:** [npm/sileo](https://registry.npmjs.org/sileo), [GitHub](https://github.com/hiaaryan/sileo) (1.8k ★), [release v0.1.6](https://github.com/hiaaryan/sileo/releases/tag/v0.1.6), [Docs](https://sileo.aaryan.design/docs)

## 1. Setup

```bash
pnpm add sileo
```

Upstream minimal form (from the package README):

```tsx
import { sileo, Toaster } from "sileo";

export default function App() {
  return <><Toaster position="top-right" /><YourApp /></>;
}
```

**CryptoDuels does NOT do that.** The real chain is two files, because `sileo` imports the
full `motion` component (not `m`), which would drag motion's whole DOM feature set into
the first load of every route — see §10. Mount point:

```tsx
// apps/web/app/(interactive)/layout.tsx  — NOT the root layout
import 'sileo/styles.css';               // static: first toast must never be unstyled
import { LazyToaster } from '@/shared/providers/LazyToaster';

const TOASTER_FILL = '#18181b';

<LazyToaster
  position="bottom-right"
  theme="light"              // light text on dark fill; "dark" = dark text on dark fill
  options={{ fill: TOASTER_FILL, roundness: 16, duration: 5000 }}
/>
```

```tsx
// apps/web/src/shared/providers/LazyToaster.tsx
type ToasterProps = ComponentProps<typeof import('sileo')['Toaster']>;
const LazySileoToaster: ComponentType<ToasterProps> = dynamic(
  () => import('sileo').then((mod) => mod.Toaster as ComponentType<ToasterProps>),
  { ssr: false },
);
export function LazyToaster(props: ToasterProps) { return <LazySileoToaster {...props} />; }
```

`ssr: false` porque el contenedor no renderiza nada en servidor (se suscribe a un store en
memoria). Los cinco layouts estáticos (`/privacy`, `/terms`, …) no lo alcanzan: nunca cargan
sileo. `apps/web/src/shared/providers/lazy-motion-boundary.test.ts` lo fija como contrato
(prohíbe `import … from 'sileo'` y el stylesheet en el layout raíz).

### `<Toaster>` props

Solo cinco props existen: `children`, `position`, `offset`, `options`, `theme`.
`roundness` va dentro de `options`, no en el `<Toaster>`; `aria-live` no es prop (§7).

Detalle: `references/toaster-props.md`

Fuente: [sileo aaryan.design/docs/api/toaster](https://sileo.aaryan.design/docs/api/toaster) · Montaje real: `apps/web/app/(interactive)/layout.tsx` + `LazyToaster` (§1, §10)

## 2. Basic Usage

```ts
import { sileo } from "sileo";

sileo.success({ title: "Duel won!" });
sileo.error({ title: "Transaction failed", description: "Insufficient USDC balance." });
sileo.warning({ title: "Low balance", description: "Deposit more USDC to keep dueling." });
sileo.info({ title: "Matchmaking", description: "Looking for an opponent..." });
```

Todos los metodos devuelven un `string` toast ID utilizable con `sileo.dismiss(id)`.

> En CryptoDuels **nunca** importes `sileo` desde un componente: usa `toast` de
> `@/shared/lib/toast` (§10), que además aplica stack cap y carga lazy.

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

Métodos: `success`, `error`, `warning`, `info`, `action`, `show` (todos devuelven un `string`
id), `promise(promise | thunk, opts)` → `Promise<T>` (misma promesa recibida), `dismiss(id)`,
`clear(position?)`. Posiciones: seis (`top|bottom` × `left|center|right`); CryptoDuels usa
`bottom-right` para no tapar el área de juego.

Campos de `SileoOptions`: `title`, `description`, `type` (override de estado para `show()`),
`position`, `duration` (`null` = sticky), `icon`, `fill`, `styles`, `roundness`, `autopilot`,
`button`. `SileoPromiseOptions<T>` lleva `loading`/`success`/`error` (valor o callback) y un
`action` opcional que reemplaza el toast de éxito.

Detalle: `references/api-reference.md`

## 6. Customization

**CryptoDuels: `fill` es el único hex permitido aquí.** El repo prohíbe hex literals en
estilos, pero `fill` alimenta un `<rect fill>` SVG — no acepta `var(--token)` de Tailwind
con `@theme`. Por eso vive como constante `TOASTER_FILL = '#18181b'` en el layout, y todo
lo demás (colores de estado) va por tokens CSS. No agregues más hex.

CryptoDuels mapea las CSS vars de Sileo a tokens `@theme` en `apps/web/app/globals.css`
en vez de redefinir colores nuevos:

```css
:root {
  --sileo-state-success: var(--accent);
  --sileo-state-error: var(--danger);
  --sileo-state-warning: var(--warning);
  --sileo-state-info: #478ad2;      /* único literal: independiente del color USDC */
  --sileo-state-loading: var(--text-muted);
  --sileo-state-action: var(--accent);
  --sileo-width: 360px;
}

[data-sileo-description] { color: var(--text-secondary); }
[data-sileo-title]       { font-family: var(--font-body); }
[data-sileo-button]      { font-family: var(--font-body); font-weight: 500; }
```

Regla de rendimiento: mantener `roundness` en `16` — multiplica el `stdDeviation` del filtro
blur, y más roundness = más área filtrada por frame (v0.1.6 ya recortó ese filtro ~40%).

Resto (defaults de CSS vars, overrides de `styles`, autopilot, per-toast examples):
`references/styling-css-variables.md`

Source: [sileo aaryan.design/docs/styling](https://sileo.aaryan.design/docs/styling)

## 7. Accessibility

Sileo usa `aria-live="polite"` **hardcodeado** en el `<section data-sileo-viewport>` y respeta
`prefers-reduced-motion` (media query que anula animaciones y transiciones). Verificado en el
código publicado de 0.1.6; no hay prop para cambiarlo.

1. **Inspecciona en runtime:** confirma `aria-live="polite"` en el DOM. Es el único valor posible.
2. **Sensitivity model:** user actions → `assertive`; background events → `polite`. Sileo cubre
   solo `polite`, así que un evento crítico necesita una región propia (ver 5).
3. **Never sole UI:** toast is ephemeral. Duel result + tx status MUST persist in panel UI.
4. **2-line cap:** WCAG 1.4.4 — cap descriptions to ~2 lines. Use inline error for more content.
5. **`<Toaster aria-live="assertive">` NO existe** (era consejo erróneo de esta skill): los tipos
   publicados solo aceptan `children`, `position`, `offset`, `options`, `theme`, y TS lo rechazaría.
   Si necesitas anuncio inmediato, monta tú un `<div role="status" aria-live="assertive">` con el
   texto del evento crítico — y deja el toast como refuerzo visual.

## 8. Anti-Patterns

| Anti-Pattern | Why | Fix |
|---|---|---|
| Toast for irreversible actions | User may miss it | Use a modal/dialog for confirm-before-act |
| >3 toasts stacked at once | Overwhelming on small screens | Rate-limit emissions; consolidate related events |
| Toast for expected behavior | Noise degrades attention | Only toast on state _changes_, not polling ticks |
| No `duration: null` for critical alerts | Auto-dismissed while offline | Use sticky toast for persistent error states |
| Top-center during gameplay | Covers game area | Use `bottom-right` throughout the app |

## 9. Sileo vs Alternatives

Compite con Sonner (shadcn/ui oficial, built-in ARIA, más maduro) y React Hot Toast.
**Choose Sonner** when you need battle-tested, actively-maintained (~400% growth en 2026,
estándar shadcn/ui para React 19). Sileo gana en lo visual (SVG morphing + spring physics) y
en customización por CSS vars (`--sileo-*`), a costa de ser pre-1.0.

Detalle: `references/comparison-sonner.md`

## 10. Wrapper `toast` (CryptoDuels)

Implementación real en `apps/web/src/shared/lib/toast.ts` — el **único** boundary de Sileo del
repo. La API es `toast.<metodo>(...)` (no `notify()` en `notify.ts`, como decía esta skill antes).

```ts
// apps/web/src/shared/lib/toast.ts  (extracto — el archivo real es la fuente de verdad)
import type { SileoOptions } from 'sileo';
import { logEvent } from '@/shared/lib/log-event';

const MAX_TOASTS = 3;
const AUTO_CLEANUP_MS = 6_000;

export const toast = {
  success(title: string, description?: string): string,
  error(title: string, description?: string): string,
  warning(title: string, description?: string): string,
  info(title: string, description?: string): string,
  sticky(title: string, description?: string): string,          // duration: null, nunca auto-dismiss
  notify(title: string, opts?: Omit<SileoOptions,'title'> & { type?: SileoOptions['type'] }): string,
  promise<T>(promise: Promise<T>, loadingTitle: string,
             successFn?: (d: T) => { title: string; description?: string },
             errorFn?: (e: unknown) => { title: string; description?: string }): Promise<T>,
  txPending<T>(...): Promise<T>,                                 // alias de promise
  action(title: string, buttonTitle: string, onClick: () => void, description?: string): string,
  dismiss(id: string): void,
  clear(): void,
} as const;

export const notify = toast.notify;     // alias de `toast.notify`
export function preloadToasts(): Promise<void>;   // opcional, ver abajo
```

### Qué hace además de reenviar

| Comportamiento | Por qué |
|---|---|
| **Carga lazy + ids locales** | `sileo` arrastra el componente `motion` completo. El wrapper hace `import('sileo')` en el primer toast y devuelve un id **local** (`toast-7`) mapeado al id real cuando el chunk llega; `dismiss()` antes de eso se recuerda y se aplica al llegar. Ningún call site hace `await`. |
| **Stack cap `MAX_TOASTS = 3`** | Al llegar al tope se dismissa el **más antiguo** (FIFO), nunca `clear()` — `approve → deposit → success` deben convivir. Fijado por `toast.test.ts` (TST.5, TST.8). |
| **`AUTO_CLEANUP_MS = 6_000`** | 5 s de `duration` + buffer de animación: libera el slot FIFO cuando el toast ya se fue solo. |
| **Fallo del chunk no rompe nada** | `catch` → `logEvent('toast_chunk_load_failed', …, 'warn')` y el próximo toast reintenta el import. Un toast es feedback, nunca un paso de un flujo de fondos. |
| **`preloadToasts()`** | Opcional: calienta el chunk si sabes que viene un toast. **No** se llama on-mount a propósito (medido: 21 KB gzip para visitantes que nunca ven un toast). |

### Por qué hay dos copias de motion

`apps/web` usa `motion ^14.8.0` (Framer Motion); `sileo@0.1.6` depende de **su propio**
`motion ^12.34.0` (resuelto a `12.43.0` en `pnpm-lock.yaml`, entrada
`sileo@0.1.6 → motion: 12.43.0`). pnpm no puede deduplicar entre majors. Medido 2026-11-09 en
`/lobby`: contenedor 21 KB + feature set de motion 35 KB gzip (52 KB), **fuera del first load**
gracias a `LazyToaster`. No concluyas que los bytes desaparecieron: se movieron.

**Reglas:** importar `toast`/`notify` desde `@/shared/lib/toast`, **nunca** `sileo` en
componentes. Migrar a Sonner = un solo archivo. Call sites reales hoy:
`apps/web/src/ws/WebSocketProvider.tsx` y `apps/web/app/(interactive)/(app)/toast-demo/page.tsx`.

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
| RPC/WS | `ws-disconnected` → `reconnected` | `toast.sticky` → `toast.success` |

**Estado real (2026-11-16):** implementados solo los de `ws/` — `WebSocketProvider.tsx` usa
`toast.error` / `toast.info` para eventos de socket, más la página demo `toast-demo`. El resto
de la tabla es el **contrato previsto** para wallet/lobby/duels, no código existente. La columna
de tipo ahora nombra el método del wrapper (`toast.sticky`, `toast.promise`, `toast.txPending`)
porque los componentes no importan `sileo`.

## 12. Maintenance Status (verificado 2026-11-16)

**Estado: SEGUIMOS — wrapper abstraccion implementado.**

Señales: última release **v0.1.6** (13 oct 2026), versión `0.1.x` pre-1.0 sin estabilidad API,
1 maintainer (`hiaaryan`), peerDep `react >=18` (resuelto `react@19.3.1`), dep runtime
`motion ^12.34.0` → 12.43.0.

Detalle: `references/maintenance-status.md`

**Nov 2026 reevaluado:** hubo ciclo de release el 2026-10-13 (7+ meses después de 0.1.5) con
bugfix de estado stale del `Toaster` en cambios de ruta, un recorte del filtro gooey (~40% menos
área en toasts con descripción) y el filtro movido de CSS a SVG. Sigue pre-1.0 y sin CHANGELOG
de repo: el único changelog público es la página de releases. Si v0.2.0 con breaking API emerge →
migrar a Sonner. El wrapper `src/shared/lib/toast.ts` ya aisla el swap.

**Alternativa preferente:** [Sonner](https://sonner.emilkowal.ski/) — shadcn/ui official, API similar (`toast.success`, `toast.promise`), stacked design, built-in ARIA.

## 13. Correction Summary

Las 20 correcciones de esta skill (2026-07 → 2026-11-16) están trazadas con su fuente en
`references/correction-history.md`. Las que más importan hoy, ya aplicadas arriba: el montaje es
`LazyToaster` (§1), el wrapper es `toast.<metodo>()` (§10), `SileoOptions.type` existe (§5) y
`<Toaster aria-live="assertive">` no existe (§7).

## 14. Reference Map

- Local detail: `references/api-reference.md`, `references/toaster-props.md`,
  `references/styling-css-variables.md`, `references/comparison-sonner.md`,
  `references/maintenance-status.md`, `references/correction-history.md`,
  `references/rules.yaml`
- Animation context: `framer-motion-game-animations`
- Wallet/tx flows: `frontend-web3`
- Official API docs: https://sileo.aaryan.design/docs/api
- Toaster docs: https://sileo.aaryan.design/docs/api/toaster
- Styling/CSS vars: https://sileo.aaryan.design/docs/styling
- Release notes (único changelog público): https://github.com/hiaaryan/sileo/releases
- Types de referencia: `dist/index.d.mts` del tarball de npm
- GitHub: https://github.com/hiaaryan/sileo
- NPM: https://registry.npmjs.org/sileo