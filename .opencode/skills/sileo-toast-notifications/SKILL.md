---
name: sileo-toast-notifications
description: >-
  Sileo toast notification library for CryptoDuels React frontend.
  Physics-based toasts (spring + gooey SVG morphing), setup with Toaster
  component, toast types (success, error, warning, info, action, loading),
  promise-based toasts for async operations, positioning, swipe-to-dismiss,
  and CryptoDuels use cases (duel result, tx status, connection state).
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

> Actualizado: 2026-06-17 — verificación profunda. Sileo sigue en `v0.1.5` (22 feb 2026), sin releases nuevos. API verificada vía Context7 (36 snippets, benchmark 91.5). Se han añadido props faltantes de `<Toaster>` y corregido defaults.

Physics-based toast notifications for React. Spring animations + gooey SVG morphing. Launched February 2026 — v0.1.5. Peer dep: React >=18 (compatible React 19). Runtime dep: `motion ^12.34.0`.

## 1. Setup

```bash
pnpm add sileo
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
        <Toaster
          position="bottom-right"
          theme="system"
          offset={{ top: 16, right: 16 }}
          options={{ duration: 5000, roundness: 16, autopilot: true }}
        />
        {children}
      </body>
    </html>
  );
}
```

`<Toaster>` is a Server Component-compatible render target — place it once at the root, outside any client boundaries.

### `<Toaster>` props

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `position` | `SileoPosition` | `"top-right"` | Default toast position |
| `theme` | `"light" \| "dark" \| "system"` | — | Theme for all toasts |
| `offset` | `number \| string \| { top?, right?, bottom?, left? }` | — | Offset from viewport edges |
| `options` | `Partial<SileoOptions>` | — | Defaults merged into every toast |
| `children` | `ReactNode` | — | Rendered before toast viewports |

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

// First arg can also be a FUNCTION returning a Promise (new)
sileo.promise(
  () => submitEntry(duelId),
  {
    position: "bottom-right",
    loading: { title: "Entering duel..." },
    success: (res) => ({ title: "Entry confirmed", description: `Duel #${res.id}` }),
    error:   (err) => ({ title: "Entry failed", description: (err as Error).message }),
    action:  (res) => ({
      title: "Duel ready",
      description: `#${res.id}`,
      button: { title: "Watch", onClick: () => openDuel(res.id) },
    }),
  },
);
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

### `SileoOptions` (TypeScript)

> **Nota:** Las versiones actuales de Sileo usan `SileoOptions` como nombre canónico. `ToastOptions` es un alias que la skill anterior inventó — NO existe en la librería. Siempre usar `SileoOptions` y derivados.

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `title` | `string` | — | Toast heading (required) |
| `description` | `ReactNode \| string` | — | Body text, supports JSX |
| `type` | `SileoState` | — | Semantic state (`"success"`, `"loading"`, `"error"`, `"warning"`, `"info"`, `"action"`) |
| `position` | `SileoPosition` | Toaster default | Per-toast position override |
| `duration` | `number \| null` | `6000` | Auto-dismiss ms; `null` = sticky |
| `icon` | `ReactNode \| null` | State icon | Custom badge icon; `null` hides it |
| `fill` | `string` | — | SVG background fill; `"black"` activates full dark-mode styling |
| `styles` | `SileoStyles` | — | Class overrides per sub-element (`title`, `description`, `badge`, `button`) |
| `roundness` | `number` | `16` | Border radius in px |
| `autopilot` | `boolean \| { expand?: number; collapse?: number }` | `true` | Auto-expand then auto-collapse before dismiss. `false` = hover only |
| `button` | `SileoButton` | — | Action button (action toasts) |

### TypeScript types

```ts
type SileoState = "success" | "loading" | "error" | "warning" | "info" | "action";
type SileoPosition = "top-left" | "top-center" | "top-right" | "bottom-left" | "bottom-center" | "bottom-right";

interface SileoStyles {
  title?:       string;
  description?: string;
  badge?:       string;
  button?:      string;
}

interface SileoButton {
  title:   string;
  onClick: () => void;
}

interface SileoOptions {
  title?:       string;
  description?: ReactNode | string;
  type?:        SileoState;
  position?:    SileoPosition;
  duration?:    number | null;
  icon?:        ReactNode | null;
  styles?:      SileoStyles;
  fill?:        string;
  roundness?:   number;
  autopilot?:   boolean | { expand?: number; collapse?: number };
  button?:      SileoButton;
}
```

## 7. Positioning

Six positions: `top-left`, `top-center`, `top-right`, `bottom-left`, `bottom-center`, `bottom-right`.

Set globally on `<Toaster position="bottom-right" />`. Override per-toast via `position` in options.

**CryptoDuels recommendation:** `bottom-right` — keeps the game area (center/left) unobstructed.

## 8. Customization

```tsx
// Dark fill for dark UI backgrounds (hex)
sileo.success({ title: "Done", fill: "#1a1a2e" });

// Dark mode shorthand — "black" triggers full dark styling (white text + translucent badge/button)
sileo.success({
  title: "Duel won",
  fill: "black",
  styles: {
    title:       "text-white!",
    description: "text-white/75!",
    badge:       "bg-white/20!",
    button:      "bg-white/10!",
  },
});

// Sticky toast (no auto-dismiss)
sileo.warning({ title: "Maintenance", duration: null });

// Custom icon
sileo.info({ title: "VRF pending", icon: <SpinnerIcon /> });

// Disable autopilot (toast stays expanded until dismissed)
sileo.info({ title: "Matchmaking active", duration: null, autopilot: false });

// Generic toast with explicit type field
sileo.show({ title: "Loading VRF proof", type: "loading" });

// Clear all toasts at a position
sileo.clear("bottom-right");

// Per-toast roundness override
sileo.success({ title: "Custom radius", roundness: 24 });
```

## 9. Accessibility

Sileo uses `aria-live="polite"` on viewport sections and respects `prefers-reduced-motion`:

1. **Inspect at runtime:** verify the rendered DOM includes `aria-live="polite"`. For user-action-triggered toasts (tx confirmations), consider splitting into a second `<Toaster>` with `aria-live="assertive"`.
2. **Sensitivity model:** user actions → `assertive`; background events → `polite`. Sileo uses a single container — split if you need both.
3. **Never sole UI:** toast is ephemeral. Duel result, tx status, and balance changes MUST persist in the panel UI — toast is a supplement, not the source of truth.
4. **Close button labels:** if you render a dismiss button, include `aria-label="Close"` with `<span aria-hidden>×</span>` inside.
5. **2-line cap:** WCAG 1.4.4 — cap descriptions to ~2 lines. If more content is needed, use an inline error state, not a toast.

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
| Unique feature | SVG morphing + spring physics | shadcn/ui official integration, stacked toasts | Battle-tested, minimal |
| Bundle size | ~motion dep | ~11KB (zero deps) | ~5KB |
| Promise support | Yes | Yes | Yes |
| Dark mode | Manual (`fill`) or `theme` prop | Automatic + `richColors` | Manual |
| shadcn/ui integration | No | Yes (official) | No |
| Swipe-to-dismiss | Built-in (30px) | No | No |
| Launched | Feb 2026 | Mature | Mature |
| 2026 status | Pre-1.0, inactive since Feb | **Community default for shadcn** | Stable |

**Choose Sileo** when visual polish and physics-based motion align with CryptoDuels' game-feel aesthetic. The gooey SVG morphing is unique in this space.

**Choose Sonner** when you need a battle-tested, actively-maintained library that's the shadcn/ui standard. Sonner has grown ~400% in 12 months and is the 2026 default for React 19 + shadcn projects.

## 12. Reference Map

- Animation context: `.claude/skills/framer-motion-game-animations`
- UI conventions: `.claude/skills/web-design-guidelines` (if present)
- Wallet/tx flows that trigger toasts: `.claude/skills/frontend-web3`
- Official docs: https://sileo.aaryan.design/docs/api
- GitHub: https://github.com/hiaaryan/sileo
- Context7: /hiaaryan/sileo (36 snippets, benchmark 91.5)

## 13. Maintenance Status (verificado 2026-06-17)

**Estado: DUDOSO — mantener wrapper de abstracción (ver §14).**

| Señal | Valor | Lectura |
|-------|-------|---------|
| Última release | v0.1.5 (22 feb 2026) | ~16 semanas sin nuevas releases |
| Versión | 0.1.x (pre-1.0) | Sin estabilidad garantizada de API |
| Maintainers activos | 1 (`hiaaryan`) + 3 contribuidores | Bus factor = 1 |
| Issues abiertos | 22 | Sin patrón visible de respuesta |
| PRs sin merge | 7+ | Comunidad contribuyendo, maintainer ausente |
| Stars | ~1.4k | Tracción inicial estabilizada (sin crecimiento) |
| Burst de releases | 10 versiones en 7 días (15-22 feb) | Burst inicial seguido de ~4 meses de silencio |
| React 19 compat | peerDep `>=18` | Compatible confirmado |
| motion compat | dep `^12.34.0` | Compatible con `framer-motion@^12.38.0` |
| Ports activos | solid-sileo, sileo-vanilla, sileo-vue | Comunidad valora la lib |
| Last push (repo) | 2026-02-22 | 4 meses de inactividad en código |

**No es "abandonada"** (umbral ~6 meses = agosto 2026), pero el patrón "burst → silencio" en una librería pre-1.0 con un único maintainer es una **señal amarilla** para CryptoDuels — la app maneja flujos USDC reales y el toast es la UI de confirmación de tx.

**Mitigación recomendada:** envolver Sileo detrás de un módulo `apps/web/lib/notify.ts` (§14) para que un eventual swap a Sonner sea un cambio de un solo archivo.

**Cuándo reevaluar:**
- **Agosto 2026** — si pasan 6 meses de inactividad sin release, migrar a Sonner
- Si aparece v0.2.0 con breaking changes en la API
- Si Next.js 17 se anuncia y Sileo sigue sin actualizar peer deps
- Antes de cada deploy a mainnet

**Alternativa preferente:** [Sonner](https://sonner.emilkowal.ski/) — shadcn/ui official, mantenida activamente, API similar (`toast.success`, `toast.error`, `toast.promise`), stacked design, built-in ARIA.

## 14. Wrapper de abstracción (recomendado para CryptoDuels)

Aísla la dependencia para permitir swap rápido:

```ts
// apps/web/lib/notify.ts
import { sileo } from "sileo";
import type { SileoOptions } from "sileo";

type N = { title: string; description?: string; duration?: number | null };
type NBtn = N & { button: { title: string; onClick: () => void } };

export const notify = {
  success: (o: N) => sileo.success({
    title: o.title, description: o.description, duration: o.duration ?? undefined,
  }),
  error:   (o: N) => sileo.error({
    title: o.title, description: o.description, duration: o.duration ?? undefined,
  }),
  warning: (o: N) => sileo.warning({
    title: o.title, description: o.description, duration: o.duration ?? undefined,
  }),
  info:    (o: N) => sileo.info({
    title: o.title, description: o.description, duration: o.duration ?? undefined,
  }),
  action:  (o: NBtn) => sileo.action({
    title: o.title, description: o.description, duration: o.duration ?? undefined, button: o.button,
  }),
  dismiss: (id: string) => sileo.dismiss(id),
  clear:   (position?: string) => sileo.clear(position as never),
  promise: <T,>(
    p: Promise<T> | (() => Promise<T>),
    msgs: { loading: N; success: N | ((v: T) => N); error: N | ((e: unknown) => N) },
  ) => sileo.promise(p as Promise<T>, msgs as never),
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
