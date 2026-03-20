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

Physics-based toast notifications for React. Spring animations + gooey SVG morphing. Launched February 2026 — v0.1.5. Peer dep: React >=18. Runtime dep: `motion ^12`.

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
