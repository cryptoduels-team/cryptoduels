---
name: sileo-toast-notifications
description: >-
  Sileo toast notification library for CryptoDuels React frontend.
  Physics-based toasts (spring + gooey SVG morphing), setup with Toaster
  component, toast types (success, error, warning, info, action), promise-based
  toasts for async operations, positioning, swipe-to-dismiss, and
  CryptoDuels use cases (duel result, tx status, connection state).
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
---

# sileo-toast-notifications

> Verificado: 2026-05-01 — versión actual `sileo@0.1.5` (publicada 22 feb 2026). Sin nuevas releases en las últimas 10 semanas. Ver §13 Maintenance Status.

Physics-based toast notifications for React. Spring animations + gooey SVG morphing. Launched February 2026 — v0.1.5. Peer dep: React >=18 (compatible React 19). Runtime dep: `motion ^12`.

## 1. Setup

```bash
npm install sileo
```

Import the CSS in your root layout (required — Sileo ships its own styles):

```tsx
// apps/web/app/layout.tsx
import "sileo/styles.css";
import { Toaster } from "sileo";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        <Toaster position="bottom-right" />
        {children}
      </body>
    </html>
  );
}
```

`<Toaster>` is a Server Component-compatible render target — place it once at the root, outside any client boundaries.

## 2. Basic Usage

```ts
import { sileo } from "sileo";

sileo.success({ title: "Duel won!" });
sileo.error({ title: "Transaction failed", description: "Insufficient USDC balance." });
sileo.warning({ title: "Low balance", description: "Deposit more USDC to keep dueling." });
sileo.info({ title: "Matchmaking", description: "Looking for an opponent..." });
```

All methods return a `string` toast ID usable with `sileo.dismiss(id)`.

## 3. Promise-Based Toasts

Perfect for deposit, withdraw, and approval flows — cycles through loading → success/error on a single toast instance:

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
```

`sileo.promise()` returns the original promise — chain `.then()` / `.catch()` normally.

## 4. Action Toasts

Toast with a single interactive button — ideal for "View on explorer" after a tx confirms:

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

## 5. CryptoDuels Use Cases

| Event | Method | Notes |
|-------|--------|-------|
| Duel won | `sileo.success({ title: "You won!", description: "Prize credited to your balance." })` | Fire after VRF resolves |
| Duel lost | `sileo.error({ title: "Duel lost", description: "Better luck next time." })` | — |
| Transaction pending | `sileo.promise(tx, { loading, success, error })` | Covers deposit / withdraw / approval |
| Entry fee locked | `sileo.info({ title: "Entry fee locked", description: "Waiting for opponent..." })` | On matchmaking join |
| WS disconnected | `sileo.warning({ title: "Connection lost", description: "Reconnecting...", duration: null })` | `duration: null` = sticky |
| WS reconnected | `sileo.success({ title: "Reconnected" })` | Dismiss previous sticky toast first |
| Balance updated | `sileo.info({ title: "Balance updated" })` | After on-chain credit |
| Rate limited | `sileo.error({ title: "Too many requests", description: "Wait a moment." })` | — |
| Opponent found | `sileo.success({ title: "Opponent found!", description: "Duel starting..." })` | Matchmaking success |

**Dismiss a sticky toast:**

```ts
const wsToastId = sileo.warning({ title: "Connection lost", duration: null });
// ...later on reconnect:
sileo.dismiss(wsToastId);
sileo.success({ title: "Reconnected" });
```

## 6. Full API Reference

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

### `SileoOptions`

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `title` | `string` | — | Toast heading (required) |
| `description` | `ReactNode \| string` | — | Body text, supports JSX |
| `position` | `SileoPosition` | Toaster default | Per-toast position override |
| `duration` | `number \| null` | `6000` | Auto-dismiss ms; `null` = sticky |
| `icon` | `ReactNode \| null` | State icon | Custom badge icon |
| `fill` | `string` | `"#FFFFFF"` | SVG background fill color |
| `styles` | `SileoStyles` | — | Class overrides per sub-element |
| `roundness` | `number` | `16` | Border radius in px |
| `button` | `SileoButton` | — | Action button (action toasts) |

### TypeScript exports

`SileoOptions`, `SileoPosition`, `SileoState`, `SileoStyles`, `SileoButton`, `SileoPromiseOptions<T>`

## 7. Positioning

Six positions: `top-left` `top-center` `top-right` `bottom-left` `bottom-center` `bottom-right`.

Set globally on `<Toaster position="bottom-right" />`. Override per-toast via `position` in options.

**CryptoDuels recommendation:** `bottom-right` — keeps the game area (center/left) unobstructed.

## 8. Customization

```tsx
// Dark fill for dark UI backgrounds
sileo.success({ title: "Done", fill: "#1a1a2e" });

// Sticky toast (no auto-dismiss)
sileo.warning({ title: "Maintenance", duration: null });

// Custom icon
sileo.info({ title: "VRF pending", icon: <SpinnerIcon /> });

// Clear all toasts at a position
sileo.clear("bottom-right");
```

## 9. Accessibility

Sileo does not currently document explicit `role="status"` / `aria-live` support. If WCAG compliance is required:

1. Verify rendered DOM includes `role="status"` and `aria-live="polite"` by inspecting the mounted `<Toaster>` node.
2. If absent, wrap the notification intent in your own `aria-live` region for critical state changes (duel result, tx confirmation).
3. Never rely solely on toast for critical actions — always reflect state in persistent UI (balance display, duel status panel).

## 10. Anti-Patterns

| Anti-Pattern | Why | Fix |
|---|---|---|
| Toast for irreversible actions | User may miss it | Use a modal/dialog for confirm-before-act |
| >3 toasts stacked at once | Overwhelming on small screens | Rate-limit emissions; consolidate related events |
| Toast for expected behavior | Noise degrades attention | Only toast on state _changes_, not routine polling ticks |
| No `duration: null` for critical alerts | WS disconnect toast auto-dismissed while still offline | Use sticky toast for persistent error states |
| Top-center position during gameplay | Covers score/game area | Use `bottom-right` throughout the app |

## 11. Sileo vs Alternatives

| | Sileo | Sonner | React Hot Toast |
|---|---|---|---|
| Unique feature | SVG morphing + spring physics | shadcn/ui official integration | Battle-tested, minimal |
| Bundle size | ~motion dep | ~2–3 KB | ~5 KB |
| Promise support | Yes | Yes | Yes |
| Dark mode | Manual (`fill`) | Automatic | Manual |
| shadcn/ui integration | No | Yes (official) | No |
| Launched | Feb 2026 | Mature | Mature |

**Choose Sileo** when visual polish and physics-based motion align with CryptoDuels' game-feel aesthetic.

## 12. Reference Map

- Animation context: `.claude/skills/framer-motion-game-animations`
- UI conventions: `.claude/skills/web-design-guidelines` (if present)
- Wallet/tx flows that trigger toasts: `.claude/skills/frontend-web3`
- Official docs: https://sileo.aaryan.design/docs/api
- GitHub: https://github.com/hiaaryan/sileo

## 13. Maintenance Status (verificado 2026-05-01)

**Estado: DUDOSO — usar con abstracción wrapper (ver §14).**

| Señal | Valor | Lectura |
|-------|-------|---------|
| Última release | v0.1.5 (22 feb 2026) | ~10 semanas sin nuevas releases |
| Versión | 0.1.x (pre-1.0) | Sin estabilidad garantizada de API |
| Maintainers activos | 1 (`hiaaryan`) | Bus factor = 1 |
| Issues abiertos | 15 | Sin patrón visible de respuesta |
| PRs sin merge | 7 | Comunidad contribuyendo, maintainer ausente |
| Stars | ~1.3k | Tracción inicial (lanzamiento midudev tweet) |
| Burst de releases | 10 versiones en 7 días (15-22 feb) | Burst inicial seguido de silencio |

**No es "abandonada"** (umbral ~6 meses), pero el patrón "burst → silencio" en una librería pre-1.0 con un único maintainer es una **señal amarilla** para CryptoDuels — la app maneja flujos USDC reales y el toast es la UI de confirmación de tx. Si Sileo se abandona y aparece un bug con React 19.x o Next 16.x, no hay garantía de fix.

**Mitigación recomendada:** envolver Sileo detrás de un módulo `apps/web/lib/notify.ts` (§14) para que un eventual swap a Sonner sea un cambio de un solo archivo, no un refactor.

**Cuándo reevaluar:**
- Antes de cada deploy a mainnet
- Si aparece v0.2.0 o el repo cumple 6 meses de inactividad
- Si Next.js 17 se anuncia y Sileo sigue sin actualizar peer deps

**Alternativa preferente si abandonado:** [Sonner](https://sonner.emilkowal.ski/) — integración oficial shadcn/ui, mantenida activamente, API muy similar (`toast.success`, `toast.error`, `toast.promise`).

## 14. Wrapper de abstracción (recomendado para CryptoDuels)

Aísla la dependencia para permitir swap rápido:

```ts
// apps/web/lib/notify.ts
import { sileo } from "sileo";

type NotifyOpts = { title: string; description?: string; durationMs?: number | null };

export const notify = {
  success: (o: NotifyOpts) => sileo.success({ title: o.title, description: o.description, duration: o.durationMs ?? undefined }),
  error:   (o: NotifyOpts) => sileo.error({ title: o.title, description: o.description, duration: o.durationMs ?? undefined }),
  warning: (o: NotifyOpts) => sileo.warning({ title: o.title, description: o.description, duration: o.durationMs ?? undefined }),
  info:    (o: NotifyOpts) => sileo.info({ title: o.title, description: o.description, duration: o.durationMs ?? undefined }),
  dismiss: (id: string) => sileo.dismiss(id),
  promise: <T,>(p: Promise<T>, msgs: { loading: NotifyOpts; success: NotifyOpts | ((v: T) => NotifyOpts); error: NotifyOpts | ((e: unknown) => NotifyOpts) }) =>
    sileo.promise(p, msgs as never),
};
```

Reglas de uso en componentes:

- **NUNCA** importar `sileo` directamente en componentes/dominios. Solo `notify`.
- Permite migrar a Sonner cambiando solo `lib/notify.ts` (mismo shape de API).
- Mantiene tipado estable aunque Sileo cambie su superficie de tipos pre-1.0.

## 15. CryptoDuels — eventos críticos a notificar

Mapeo dominio → evento → tipo de toast (todos via `notify.*`, no `sileo.*`):

| Dominio | Evento | Tipo |
|---------|--------|------|
| `wallet/` | `connected` | `info` |
| `wallet/` | `disconnected` | `warning` (sticky) |
| `wallet/` | `wrong-chain` | `error` (sticky hasta switch) |
| `wallet/` | `deposit-pending` → `confirmed` | `promise` |
| `wallet/` | `withdraw-pending` → `confirmed` | `promise` |
| `wallet/` | `approval-pending` → `confirmed` | `promise` |
| `lobby/` | `matchmaking-joined` | `info` (sticky con `dismiss` en match) |
| `lobby/` | `opponent-found` | `success` |
| `lobby/` | `cancel-duel` | `info` |
| `duels/` | `duel-resolved-won` | `success` |
| `duels/` | `duel-resolved-lost` | `error` (tono neutro, no dramático) |
| `duels/` | `vrf-pending` | `info` (con icon spinner) |
| `auth/` | `siwe-signed` | success silencioso (opcional) |
| `auth/` | `siwe-failed` | `error` |
| RPC/WS | `rate-limited` | `error` |
| RPC/WS | `rpc-error` | `error` con opción "reintentar" (`action`) |
| RPC/WS | `ws-disconnected` → `reconnecting` → `reconnected` | warning sticky → success al volver |

Regla: nunca usar toast como única UI — el balance, estado de duelo y resultado **deben** persistir en panel UI (regla blockchain-game-security).
