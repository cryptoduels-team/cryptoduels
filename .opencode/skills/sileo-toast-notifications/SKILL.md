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
  version: "0.1.5"
---

# sileo-toast-notifications

> Actualizado: 2026-07-11 — NPM v0.1.5 estable (sin releases nuevos). API verificada vía Context7 (36 snippets, benchmark 91.5). Se corrigió `ToastOptions` → `SileoOptions`. Wrapper de abstracción recomendado. Sonner es alternativa preferente (shadcn official, activamente mantenida, ~400% growth en 2026).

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

`<Toaster>` is a Server Component-compatible render target — place it once at the root.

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

// First arg can also be a FUNCTION returning a Promise (new)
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

> `ToastOptions` es alias inventado en version anterior de la skill — NO existe en la librería. Siempre usar `SileoOptions`.

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `title` | `string` | — | Toast heading (required) |
| `description` | `ReactNode \| string` | — | Body text, supports JSX |
| `type` | `SileoState` | — | `"success"`, `"loading"`, `"error"`, `"warning"`, `"info"`, `"action"` |
| `position` | `SileoPosition` | Toaster default | Per-toast position override |
| `duration` | `number \| null` | `6000` | Auto-dismiss ms; `null` = sticky |
| `icon` | `ReactNode \| null` | State icon | Custom badge; `null` hides it |
| `fill` | `string` | — | SVG background fill; `"black"` activates dark mode |
| `styles` | `SileoStyles` | — | Class overrides per sub-element |
| `roundness` | `number` | `16` | Border radius in px |
| `autopilot` | `boolean \| { expand?: number; collapse?: number }` | `true` | Auto-expand then auto-collapse |
| `button` | `SileoButton` | — | Action button |

```ts
type SileoState = "success" | "loading" | "error" | "warning" | "info" | "action";
type SileoPosition = "top-left" | "top-center" | "top-right" | "bottom-left" | "bottom-center" | "bottom-right";

interface SileoStyles { title?: string; description?: string; badge?: string; button?: string; }
interface SileoButton { title: string; onClick: () => void; }
interface SileoOptions {
  title?: string; description?: ReactNode | string; type?: SileoState;
  position?: SileoPosition; duration?: number | null; icon?: ReactNode | null;
  styles?: SileoStyles; fill?: string; roundness?: number;
  autopilot?: boolean | { expand?: number; collapse?: number }; button?: SileoButton;
}
```

### Positioning

Six positions. CryptoDuels recommendation: `bottom-right` — keeps game area unobstructed.

## 6. Customization

```ts
// Dark mode shorthand — "black" triggers full dark styling
sileo.success({ title: "Duel won", fill: "black", styles: { badge: "bg-white/20!" } });
sileo.warning({ title: "Maintenance", duration: null }); // sticky
sileo.info({ title: "VRF pending", icon: <SpinnerIcon /> });
sileo.info({ title: "Matchmaking", duration: null, autopilot: false });
sileo.show({ title: "Loading VRF proof", type: "loading" });
sileo.clear("bottom-right");
sileo.success({ title: "Custom radius", roundness: 24 });
```

## 7. Accessibility

Sileo uses `aria-live="polite"` on viewport sections and respects `prefers-reduced-motion`:

1. **Inspect at runtime:** verify `aria-live="polite"` in rendered DOM. For user-action toasts (tx confirmations), consider a second `<Toaster>` with `aria-live="assertive"`.
2. **Sensitivity model:** user actions → `assertive`; background events → `polite`.
3. **Never sole UI:** toast is ephemeral. Duel result + tx status MUST persist in panel UI.
4. **Close button labels:** include `aria-label="Close"` with `<span aria-hidden>×</span>`.
5. **2-line cap:** WCAG 1.4.4 — cap descriptions to ~2 lines. Use inline error for more content.

## 8. Anti-Patterns

| Anti-Pattern | Why | Fix |
|---|---|---|
| Toast for irreversible actions | User may miss it | Use a modal/dialog for confirm-before-act |
| >3 toasts stacked at once | Overwhelming on small screens | Rate-limit emissions; consolidate related events |
| Toast for expected behavior | Noise degrades attention | Only toast on state _changes_, not polling ticks |
| No `duration: null` for critical alerts | WS disconnect auto-dismissed while offline | Use sticky toast for persistent error states |
| Top-center during gameplay | Covers game area | Use `bottom-right` throughout the app |

## 9. Sileo vs Alternatives

| | Sileo | Sonner | React Hot Toast |
|---|---|---|---|
| Unique feature | SVG morphing + spring physics | shadcn/ui official, stacked | Battle-tested, minimal |
| Bundle size | ~motion dep | ~11KB | ~5KB |
| Promise support | Yes | Yes | Yes |
| Dark mode | Manual or `theme` prop | Automatic + `richColors` | Manual |
| Swipe-to-dismiss | Built-in | No | No |
| Status | Pre-1.0, inactive since Feb 2026 | **Community default** | Stable |

**Choose Sonner** when you need battle-tested, actively-maintained. ~400% growth in 2026, shadcn/ui standard for React 19.

## 10. Wrapper de abstracción (CryptoDuels)

```ts
// apps/web/lib/notify.ts
import { sileo } from "sileo";
import type { SileoOptions } from "sileo";

type N = { title: string; description?: string; duration?: number | null };
type NBtn = N & { button: { title: string; onClick: () => void } };

export const notify = {
  success: (o: N) => sileo.success({ title: o.title, description: o.description, duration: o.duration ?? undefined }),
  error:   (o: N) => sileo.error({ title: o.title, description: o.description, duration: o.duration ?? undefined }),
  warning: (o: N) => sileo.warning({ title: o.title, description: o.description, duration: o.duration ?? undefined }),
  info:    (o: N) => sileo.info({ title: o.title, description: o.description, duration: o.duration ?? undefined }),
  action:  (o: NBtn) => sileo.action({ title: o.title, description: o.description, duration: o.duration ?? undefined, button: o.button }),
  dismiss: (id: string) => sileo.dismiss(id),
  clear:   (position?: string) => sileo.clear(position as never),
  promise: <T,>(p: Promise<T> | (() => Promise<T>), msgs: { loading: N; success: N | ((v: T) => N); error: N | ((e: unknown) => N) }) =>
    sileo.promise(p as Promise<T>, msgs as never),
};
```

Reglas: NUNCA importar `sileo` directamente en componentes. Solo `notify`. Permite migrar a Sonner cambiando un solo archivo.

## 11. CryptoDuels — eventos críticos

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

## 12. Maintenance Status (verificado 2026-07-11)

**Estado: SEGUIMOS — wrapper abstraccion implementado.**

| Señal | Valor | Lectura |
|-------|-------|---------|
| Última release | v0.1.5 (22 feb 2026) | ~14 sem sin releases nuevos |
| Versión | 0.1.x (pre-1.0) | Sin estabilidad API garantizada |
| Maintainers | 1 (`hiaaryan`) + 3 contrib. | Bus factor = 1 |
| Issues abiertos | 22 | Sin patrón visible de respuesta |
| Last push (repo) | 2026-02-22 | ~5 meses inactividad |
| React 19 compat | peerDep `>=18` | Compatible confirmado |

**Agosto 2026 reevaluado:** 6 meses de inactividad alcanzados. Wrapper `lib/notify.ts` mitiga swap. Si v0.2.0 con breaking API emerge → migrar a Sonner. Sonner creció ~400% en 2026 y es el 2026 default para React 19 + shadcn.

**Alternativa preferente:** [Sonner](https://sonner.emilkowal.ski/) — shadcn/ui official, API similar (`toast.success`, `toast.promise`), stacked design, built-in ARIA.

## 13. Reference Map

- Animation context: `framer-motion-game-animations`
- Wallet/tx flows: `frontend-web3`
- Official docs: https://sileo.aaryan.design/docs/api
- GitHub: https://github.com/hiaaryan/sileo
- Context7: /hiaaryan/sileo (36 snippets, benchmark 91.5)

(End of file - total 223 lines)