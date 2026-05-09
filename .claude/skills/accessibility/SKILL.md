---
name: accessibility
description: Audit and improve web accessibility following WCAG 2.2 guidelines for CryptoDuels. Use when asked to "improve accessibility", "a11y audit", "WCAG compliance", "screen reader support", "keyboard navigation", "make accessible", or working on game UI, wallet flows, or duel screens.
license: MIT
metadata:
  author: web-quality-skills (adapted for CryptoDuels)
  version: "2.1"
  stack: Next.js 16.2, React 19, Tailwind v4, shadcn/ui, Framer Motion 12
  updated: "2026-05-02"
  wcag_baseline: "WCAG 2.2 (Dec 2024 update) — ISO/IEC 40500:2025"
  aria_watch: "WAI-ARIA 1.3 First Public Working Draft (2024-01, evolving)"
scope: frontend
auto_invoke:
  - "Use when asked to \"improve accessibility\", \"a11y audit\", \"WCAG compliance\", \"screen reader support\", \"keyboard navigation\", \"make accessible\", or working on game UI, wallet flows, or duel screens"
---

# Accessibility (a11y) — CryptoDuels

Comprehensive accessibility guidelines based on WCAG 2.2, adapted for CryptoDuels: a real-time P2P
gaming platform built with Next.js 16.2, React 19, Tailwind CSS v4, shadcn/ui (Radix primitives),
and Framer Motion 12. Target: WCAG 2.2 AA compliance.

**Standards baseline (2026)**:
- WCAG 2.2 (Dec 2024 errata applied) — formally **ISO/IEC 40500:2025** (procurement-grade reference)
- ARIA 1.2 (stable) + selectively adopt ARIA 1.3 additions where assistive tech support exists
- NVDA 2025 + JAWS 2025 + VoiceOver iOS 26 / macOS Tahoe 26 as primary test matrix
- ADA Title II deadline extended +1y (DOJ April 2026); HHS Section 504 unchanged at 2026-05-11.
  CryptoDuels is non-US-public-entity, but EAA 2025 (EU) still applies — keep AA as the legal floor.

## Stack-specific foundations

### React 19: useId for ARIA linking

Always use `useId` for ARIA attribute connections. Never hardcode IDs — components may render
multiple times (duel cards, tier selectors, game lobbies).

```tsx
import { useId } from 'react'

function TierSelector({ tier, error }: { tier: string; error?: string }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={`${id}-tier`}>Tier de entrada</label>
      <select
        id={`${id}-tier`}
        aria-describedby={error ? `${id}-error` : undefined}
        aria-invalid={!!error}
      >
        <option value="1">1 USDC</option>
        <option value="5">5 USDC</option>
        <option value="25">25 USDC</option>
      </select>
      {error && <p id={`${id}-error`} role="alert">{error}</p>}
    </div>
  )
}
```

### Next.js 16: metadata, lang, viewport

```tsx
// app/layout.tsx — lang is set on <html>, metadata exports handle the rest
export const metadata = {
  title: 'CryptoDuels — Duelos P2P en Ronin',
  description: 'Plataforma de duelos 1v1 con USDC en blockchain Ronin',
}

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  // DO NOT set maximumScale: 1 or userScalable: false — breaks WCAG 1.4.4 (Resize Text)
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es"> {/* CryptoDuels UI is in Spanish */}
      <body>{children}</body>
    </html>
  )
}
```

### Tailwind v4 accessibility utilities

| Utility | Purpose | CryptoDuels use |
|---------|---------|-----------------|
| `sr-only` | Visually hidden, screen-reader accessible | Icon-only buttons (Phosphor icons) |
| `not-sr-only` / `focus:not-sr-only` | Restore visibility on focus | Skip links |
| `focus-visible:ring-2` | Keyboard-only focus ring | All interactive elements |
| `outline-hidden` | Hides outline, preserves in forced-colors mode (v4 change) | Custom focus styles |
| `motion-reduce:*` | Respect `prefers-reduced-motion` | Duel animations, transitions |
| `motion-safe:*` | Apply only when motion is OK | Entry animations |
| `forced-colors:*` | Style for Windows High Contrast | Token colors, borders |
| `forced-color-adjust-none` | Opt out of forced color adjustments | Game result indicators |

**Tailwind v4 breaking change**: `outline-none` now sets `outline-style: none` (no longer preserves
forced-colors outline). Use `outline-hidden` instead for accessible hidden outlines.

### shadcn/ui + Radix: built-in a11y

shadcn/ui components (Dialog, AlertDialog, DropdownMenu, Select, Tabs) are built on Radix
primitives which provide WAI-ARIA compliance out of the box:

- **Focus trapping** in modals/dialogs (automatic)
- **Keyboard navigation** (Arrow keys in menus, Escape to close)
- **ARIA roles/attributes** (role="dialog", aria-modal, aria-expanded)
- **Focus return** on close (back to trigger element)

**Developer responsibilities** (Radix does NOT handle these):
- Provide meaningful `aria-label` or `aria-labelledby` on Dialog/AlertDialog
- Use semantic HTML within Radix components
- Ensure logical reading order in custom compositions
- Handle error messages and validation states with proper ARIA

```tsx
// CryptoDuels dialog pattern — always provide accessible title
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog'

function DepositDialog({ open, onOpenChange }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Depositar USDC</DialogTitle>
        <DialogDescription>
          Introduce la cantidad de USDC que quieres depositar en tu cuenta de duelos.
        </DialogDescription>
        {/* form content */}
      </DialogContent>
    </Dialog>
  )
}
```

### ARIA 1.3 — selective adoption (watch-only baseline)

ARIA 1.3 is at **First Public Working Draft** (since 2024-01, ARIA WG actively iterating in 2026).
Default to ARIA 1.2 for all production code. Only adopt 1.3 additions when AT support is verified
for our target matrix (NVDA 2025, JAWS 2025, VoiceOver iOS 26 / macOS Tahoe 26).

| ARIA 1.3 addition | Type | CryptoDuels use case | Adopt now? |
|-------------------|------|----------------------|-----------|
| `role="suggestion"` | role | n/a (collaborative editing) | No |
| `role="comment"` | role | n/a (no comment threads) | No |
| `role="mark"` | role | Highlight winning move/dice in result | Optional — falls back gracefully |
| `aria-description` | property | Long-form context on action buttons (deposit, withdraw) | Yes — falls back to `aria-describedby` if unsupported |
| `aria-braillelabel` | property | Compact labels for braille displays (e.g. "+5 USDC" vs "Ganaste cinco USDC") | Yes — only added value, no regression |
| `aria-brailleroledescription` | property | Game piece role for braille | No (premature — chess.js board still WIP) |
| `aria-actions` | property | Blocked in WG (Safari TP only behind flag) | No |
| `aria-details` (multiple IDREFs) | property update | Link rules + history to a duel result | Yes — already widely supported |

**Rule**: never replace `aria-describedby` with `aria-description` — use both when adopting, since
older AT versions ignore unknown attributes silently. Aditive only.

---

## Framer Motion: accessible animations

### Site-wide reduced motion with MotionConfig

Wrap the app in `MotionConfig` with `reducedMotion="user"` to automatically handle
`prefers-reduced-motion`. This disables transform and layout animations while preserving
opacity and color transitions.

```tsx
// app/providers.tsx
import { MotionConfig } from 'framer-motion'

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      {children}
    </MotionConfig>
  )
}
```

| `reducedMotion` value | Behavior |
|----------------------|----------|
| `"user"` | Respects OS setting — disables transforms, keeps opacity (recommended) |
| `"always"` | Always reduce motion (user override via settings) |
| `"never"` | Never reduce motion (ignore OS setting — avoid this) |

### Per-component control with useReducedMotion

For game animations (coin flip, dice roll, card reveal) use `useReducedMotion()` for
fine-grained control — replace transform animations with opacity-only when reduced motion
is active. See [A11Y-PATTERNS.md](references/A11Y-PATTERNS.md#framer-motion-reduced-motion-patterns) for full code examples.

### Animation a11y rules for CryptoDuels

| Rule | Implementation |
|------|---------------|
| Duel results MUST be announced to screen readers | `role="status"` + `aria-live="polite"` on result container |
| Coin flip / dice roll: reduce to fade for reduced-motion | Replace transform animations with opacity-only |
| Countdown timers: provide text alternative | `aria-label` with remaining time, update via `aria-live` |
| Auto-playing game animations: allow pause | Provide pause control or honor `prefers-reduced-motion` |
| Flash/strobe effects: NEVER exceed 3/second | WCAG 2.3.1 — critical for photosensitive users |
| GSAP scroll animations (landing): wrap in `gsap.matchMedia()` | Use `(prefers-reduced-motion: no-preference)` condition |

---

## WCAG 2.2 principles: POUR

| Principle | Description |
|-----------|-------------|
| **P**erceivable | Content can be perceived through different senses |
| **O**perable | Interface can be operated by all users |
| **U**nderstandable | Content and interface are understandable |
| **R**obust | Content works with assistive technologies |

### Conformance levels

| Level | Requirement | CryptoDuels target |
|-------|-------------|-------------------|
| **A** | Minimum accessibility | Must pass |
| **AA** | Standard compliance | Must pass (legal requirement, EAA 2025) |
| **AAA** | Enhanced accessibility | Best effort on gaming-relevant criteria |

---

## Perceivable

### Text alternatives (1.1)

**Phosphor icons (CryptoDuels uses @phosphor-icons/react Light):**

```tsx
import { Wallet } from '@phosphor-icons/react'

{/* Interactive icon — needs accessible name */}
<button aria-label="Conectar wallet">
  <Wallet size={24} aria-hidden="true" weight="light" />
</button>

{/* Decorative icon next to text — hide from AT */}
<button>
  <Wallet size={20} aria-hidden="true" weight="light" />
  <span>Depositar</span>
</button>

{/* Icon with sr-only text (alternative pattern) */}
<button>
  <Wallet size={24} aria-hidden="true" weight="light" />
  <span className="sr-only">Conectar wallet</span>
</button>
```

### Color contrast (1.4.3, 1.4.6)

| Text size | AA minimum | AAA enhanced |
|-----------|------------|--------------|
| Normal text (< 18px / < 14px bold) | 4.5:1 | 7:1 |
| Large text (>= 18px / >= 14px bold) | 3:1 | 4.5:1 |
| UI components & graphics | 3:1 | 3:1 |

**CryptoDuels convention**: Zero hex literals in components. All colors via design tokens
(`bg-background-subtle`, `text-foreground`, etc.). If a token has insufficient contrast,
fix it in `globals.css` — never override with arbitrary values.

```css
/* Use forced-colors variant for high-contrast mode */
.duel-result-win {
  @apply text-emerald-400 forced-colors:text-[CanvasText] forced-colors:border forced-colors:border-[Highlight];
}
```

Don't rely on color alone for duel results — always combine color + icon + text:
```tsx
{/* Win indicator: green + trophy icon + text */}
<div className="flex items-center gap-2 text-emerald-400">
  <Trophy aria-hidden="true" weight="light" />
  <span>Victoria — +{prize} USDC</span>
</div>
```

---

## Operable

### Keyboard accessible (2.1)

All CryptoDuels flows must be keyboard-operable:
- Wallet connection flow
- Deposit/withdraw USDC
- Game selection + tier picker
- Matchmaking queue (join/leave)
- Duel gameplay (coin flip action, dice roll)
- Result screen + rematch

shadcn/ui buttons and form controls handle this automatically. For custom interactive
elements, ensure both click and keyboard activation:

```tsx
// Use native <button> — NEVER div with onClick for interactive elements
<button onClick={handleJoinQueue}>Buscar duelo</button>
```

### Focus management in game flows

```tsx
import { useRef, useEffect } from 'react'

function DuelResult({ winner, onRematch }: Props) {
  const resultRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // Move focus to result when duel resolves — critical for screen reader users
    resultRef.current?.focus()
  }, [winner])

  return (
    <div ref={resultRef} tabIndex={-1} role="status" aria-live="polite">
      <h2>{winner ? 'Has ganado' : 'Has perdido'}</h2>
      <button onClick={onRematch}>Revancha</button>
    </div>
  )
}
```

### Focus visible (2.4.7)

```css
/* Global focus style — applied via Tailwind v4 */
:focus-visible {
  @apply ring-2 ring-primary ring-offset-2 ring-offset-background outline-hidden;
}
```

### Focus not obscured (2.4.11)

Account for sticky headers/navbars when scrolling to focused elements:
```css
:focus { scroll-margin-top: 80px; scroll-margin-bottom: 60px; }
:target { scroll-margin-top: 80px; }
```

### Skip links (2.4.1)

```tsx
{/* In layout.tsx — first element in body */}
<a
  href="#main-content"
  className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:bg-background focus:px-4 focus:py-2 focus:rounded-md focus:ring-2 focus:ring-primary"
>
  Ir al contenido principal
</a>
{/* ... */}
<main id="main-content" tabIndex={-1}>
```

### Target size (2.5.8)

Interactive targets: minimum **24x24px** (AA), recommended **44x44px** for touch (mobile gaming).
CryptoDuels is mobile-first (PWA) so 44px is the standard:

```tsx
// All action buttons in duel UI
<button className="min-h-11 min-w-11 inline-flex items-center justify-center">
  {/* 44px = min-h-11 in Tailwind (11 * 4px) */}
</button>
```

### Motion (2.3) — see Framer Motion section above

---

## Understandable

### Page language (3.1.1)

CryptoDuels UI is in **Spanish (es)**. Set `lang="es"` on `<html>`. For blockchain terms
in English, mark language changes:

```tsx
<p>Conecta tu <span lang="en">wallet</span> para empezar.</p>
```

### Wallet authentication (3.3.8 — accessible authentication)

CryptoDuels uses SIWE (Sign-In with Ethereum) — a wallet signature, not a cognitive test.
This satisfies WCAG 3.3.8 as it's a non-cognitive authentication method. Ensure the
signature prompt is announced:

```tsx
<div role="status" aria-live="polite">
  Firma el mensaje en tu wallet para iniciar sesion.
</div>
```

### Error handling in deposit/withdraw

Use `useId` + `aria-invalid` + `aria-describedby` for all form inputs. Focus first error
on submit. See [A11Y-PATTERNS.md](references/A11Y-PATTERNS.md#error-handling-react-19--useid) for full deposit form pattern.

---

## Robust

### Live regions for game state

CryptoDuels has frequent dynamic updates (matchmaking status, duel countdown, results).
Use `aria-live` regions strategically:

| Context | `aria-live` | Why |
|---------|-------------|-----|
| Matchmaking "Buscando oponente..." | `polite` | Non-urgent status |
| Duel countdown "3... 2... 1..." | `assertive` | Time-critical |
| Duel result "Victoria / Derrota" | `polite` | Important but not interrupting |
| Transaction status (depositing, confirming) | `polite` | Background process |
| Error: "Fondos insuficientes" | `assertive` | Requires immediate attention |

```tsx
{/* Matchmaking status — updates announced to screen readers */}
<div role="status" aria-live="polite" aria-atomic="true">
  {status === 'searching' && 'Buscando oponente...'}
  {status === 'found' && 'Oponente encontrado. Preparando duelo...'}
  {status === 'ready' && 'Duelo listo. Comienza en 3 segundos.'}
</div>
```

---

## Gaming-specific a11y patterns

### Real-time duel UI

Fast-paced gaming adds unique accessibility challenges:

1. **Never auto-dismiss results** — keep win/loss screen until user acts
2. **Provide text alternatives for all visual game outcomes** — coin result, dice number, card value
3. **Announce state transitions** — "Tu turno", "Esperando al oponente", "Duelo resuelto"
4. **Avoid time pressure on non-gameplay actions** — wallet signing, deposit confirmation
5. **Offer rematch/exit clearly** — large touch targets, keyboard accessible
6. **Sound effects need visual equivalents** — icon flash, text label, or haptic feedback

### Chess game accessibility

```tsx
// Chess board needs proper ARIA for screen readers
<div
  role="application"
  aria-label="Tablero de ajedrez"
  aria-describedby="chess-status"
>
  {/* react-chessboard renders the board */}
  <div id="chess-status" role="status" aria-live="polite">
    {currentMove && `Ultimo movimiento: ${currentMove}`}
  </div>
</div>
```

### Transaction status announcements

Use `role="status"` + `aria-live="polite"` for pending/confirmed, `role="alert"` for failures.
See [A11Y-PATTERNS.md](references/A11Y-PATTERNS.md#live-regions-and-notifications) for full pattern.

---

## Screen reader / OS test matrix (2026)

CryptoDuels target matrix — verify announcements & focus on at least one row per platform per
release. Run before any duel-flow or wallet-flow PR ships to mainnet.

| Platform | AT (version) | Focus areas |
|----------|--------------|-------------|
| Windows | NVDA 2025.x | SPA focus management (matchmaking transitions), duel result announcement, deposit/withdraw forms |
| Windows | JAWS 2025 | Forms mode on deposit input, FSCompanion does NOT inject extra announcements |
| iOS 26 | VoiceOver (iPhone) | Touch gestures on game buttons, Accessibility Reader on results, Liquid Glass contrast |
| macOS Tahoe (26) | VoiceOver | Rotor navigation lobby → duel → wallet, Activities for verbosity tuning |
| Android | TalkBack | Touch targets ≥ 44px, swipe to navigate matchmaking |

**NVDA 2025 nuance**: improved SPA focus detection means our `useEffect` focus moves on duel
resolve are now correctly announced. Do NOT add redundant `aria-live` on the same node — NVDA
will double-speak.

**iOS 26 / macOS Tahoe (Liquid Glass) caveat**: Apple's translucent UI (system menus/popovers)
has measurable contrast regressions for low-vision users (per 2025 Apple Vision Accessibility
Report Card). CryptoDuels's `bg-background-subtle` tokens MUST keep ≥ 4.5:1 contrast even when
rendered behind translucent system surfaces (PWA install banner, iOS share sheet, etc.). When in
doubt, opt out with explicit solid backgrounds for game results and wallet confirmations.

**Apple Accessibility Nutrition Labels (App Store)**: as a PWA we don't ship to the App Store
today, but if Ronin Mobile or a wrapped iOS build is added later, we must declare:
VoiceOver, Voice Control, Larger Text, Sufficient Contrast, Reduced Motion. Track this for the
"Add to Home Screen" experience metadata too.

---

## Testing checklist

### Automated

```bash
# Lighthouse accessibility audit (still the fastest smoke test)
npx lighthouse https://localhost:3000 --only-categories=accessibility

# axe-core CLI 4.11.x — current production version (used by qa-visual)
npx @axe-core/cli https://localhost:3000

# Playwright integration — covered in playwright-best-practices skill
# import AxeBuilder from '@axe-core/playwright'

# Biome 2.4 a11y lint rules (replaces jsx-a11y)
pnpm exec biome check apps/web --only=a11y
```

### Manual testing

- [ ] **Keyboard navigation**: Tab through entire duel flow (connect -> deposit -> matchmake -> play -> withdraw)
- [ ] **Screen reader (Win)**: NVDA 2025 — matchmaking announcements, duel results, transaction status
- [ ] **Screen reader (iOS 26)**: VoiceOver on iPhone — touch gesture flow, Accessibility Reader on results
- [ ] **Screen reader (macOS Tahoe)**: VoiceOver Rotor — landmarks, headings, links
- [ ] **Zoom**: Content usable at 200% zoom, no horizontal scroll at 320px width
- [ ] **High contrast**: Windows High Contrast Mode + iOS Increase Contrast, verify forced-colors tokens
- [ ] **Liquid Glass overlap (iOS 26)**: confirm result modals stay legible behind translucent system UI
- [ ] **Reduced motion**: `prefers-reduced-motion: reduce` — coin flip / dice fade instead of transform
- [ ] **Focus order**: Logical tab order in duel UI, focus returns to trigger after dialog close
- [ ] **Target size**: All buttons >= 44px on mobile, >= 24px on desktop (WCAG 2.5.8 AA)
- [ ] **Dragging alt (2.5.7)**: Any drag has tap/click alternative (chess piece move, slider, drag-to-deposit)
- [ ] **Focus not obscured (2.4.11)**: Sticky header/nav never hides focused element on scroll
- [ ] **Color independence**: Win/loss distinguishable without color (icon + text)
- [ ] **Language**: `lang="es"` on html, `lang="en"` on English terms (wallet, blockchain)

---

## Common issues by impact

### Critical (fix immediately)
1. Missing form labels (deposit/withdraw inputs)
2. Game results not announced to screen readers
3. Insufficient color contrast on dark gaming theme
4. Keyboard traps in modal flows (wallet connect, deposit)
5. No focus indicators on interactive elements

### Serious (fix before launch)
1. Missing `lang="es"` on html element
2. Missing heading structure in game screens
3. Non-descriptive button text ("Click here" vs "Depositar USDC")
4. Auto-playing game animations without reduced-motion respect
5. Missing skip link

### Moderate (fix soon)
1. Missing `aria-label` on Phosphor icon buttons
2. Transaction status not announced via `aria-live`
3. Missing error identification on form inputs
4. Matchmaking timer without text alternative
5. Missing landmark regions (`<main>`, `<nav>`, `<aside>`)

## References

- [WCAG 2.2 Quick Reference](https://www.w3.org/WAI/WCAG22/quickref/)
- [WCAG 2.2 Errata (W3C)](https://www.w3.org/WAI/WCAG22/errata/) — last updated 2026-03-05
- [WAI-ARIA 1.3 Editor's Draft](https://w3c.github.io/aria/) — watch-only, ARIA WG meeting minutes 2026-04
- [WAI-ARIA Authoring Practices Guide](https://www.w3.org/WAI/ARIA/apg/)
- [Game Accessibility Guidelines](https://gameaccessibilityguidelines.com/)
- [Radix UI Accessibility Overview](https://www.radix-ui.com/primitives/docs/overview/accessibility)
- [Framer Motion Accessibility](https://motion.dev/docs/react-accessibility)
- [Tailwind CSS Accessibility Utilities](https://tailwindcss.com/docs/forced-color-adjust)
- [Apple iOS 26 / macOS Tahoe Accessibility](https://www.apple.com/macos/feature-availability/)
- [2025 Apple Vision Accessibility Report Card](https://mjtsai.com/blog/2026/04/22/2025-apple-vision-accessibility-report-card/)
- [WCAG criteria reference](references/WCAG.md)
- [Accessibility code patterns](references/A11Y-PATTERNS.md)
