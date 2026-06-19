---
name: pwa-mobile-optimization
description: >-
  PWA setup for CryptoDuels on Next.js 16.2 App Router. Web app manifest,
  service worker (Serwist), installability criteria, viewport and touch
  optimization for mobile gaming, offline fallback page, and roadmap
  toward React Native + Ronin Wallet mobile.
  Triggers on PWA, manifest, service worker, mobile, installable,
  offline, viewport, touch, Serwist, next-pwa, React Native.
trigger: "cuando se optimiza para mobile o se configura PWA"
scope: frontend
auto_invoke:
  - "Setting up PWA for mobile users"
  - "Configuring web app manifest"
  - "Optimizing touch interactions for mobile gaming"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/manifest*"
    - "**/sw.*"
    - "**/service-worker*"
    - "**/app/layout*"
  priority: 50
---

# PWA & Mobile Optimization — CryptoDuels

## 1. Mobile Strategy

| Phase | Approach | Effort | When |
|-------|----------|--------|------|
| Phase 1 | PWA (installable web app) | Low | Post-MVP |
| Phase 2 | React Native + Ronin Waypoint SDK | High | When PWA is not enough |

PWA first: users install via browser "Add to Home Screen" — no app store, no rebuild. React Native only when push notifications (pre-iOS 16.4), native wallet deep links, or app store presence become requirements.

## 2. Installability Criteria

| Requirement | Detail |
|-------------|--------|
| HTTPS | Mandatory. Service workers only register over secure origins. Vercel handles this. |
| Web App Manifest | `app/manifest.ts` via Next.js built-in. Must include `name`, `start_url`, `display`, `icons`. |
| Icons | Minimum 192×192 and 512×512 PNG in `public/`. Maskable icon recommended. |
| Service Worker | Registered and active. Serwist handles this. |
| `display` mode | Must be `standalone`, `fullscreen`, or `minimal-ui`. |

Chrome fires `beforeinstallprompt` only when all criteria pass. Missing any one disables the install prompt entirely. **Chromium-only event** (Chrome, Edge, Opera, Brave, Samsung). Firefox does not fire it; iOS Safari has no auto-install prompt at all — users must use Share → Add to Home Screen manually.

> **iOS 26 update (2026)**: every site added to the Home Screen now opens as a web app by default — no more "open in Safari" fallback. Combined with Safari 18.4 (Declarative Web Push, Screen Wake Lock), iOS PWA UX is materially better than it was 12 months ago. Still no auto-install prompt though — install discovery is still manual on iOS.

### Richer install dialog on Android Chrome

If the manifest provides `description` and `screenshots[]`, Chrome shows a fuller app-store-style install dialog instead of the small infobar. For CryptoDuels, add 2-3 portrait screenshots (game lobby, active duel, result reveal) — increases install conversion meaningfully.

```ts
// app/manifest.ts — add screenshots
screenshots: [
  { src: '/screenshots/lobby.png', sizes: '1080x1920', type: 'image/png', form_factor: 'narrow' },
  { src: '/screenshots/duel.png', sizes: '1080x1920', type: 'image/png', form_factor: 'narrow' },
],
```

## 3. Manifest Setup

Next.js 16 App Router: create `app/manifest.ts` (TypeScript, server-rendered).

```ts
// app/manifest.ts
import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'CryptoDuels',
    short_name: 'CryptoDuels',
    description: '1v1 on-chain duels on Ronin. Coin flip, dice, and more.',
    start_url: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0a0a0f',
    theme_color: '#6d28d9',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    categories: ['games', 'entertainment'],
  }
}
```

No `<link rel="manifest">` needed — Next.js injects it automatically from `app/manifest.ts`.

## 4. Service Worker — Serwist

`next-pwa` is unmaintained. **Serwist** is the maintained successor (Workbox 7+ under the hood). Official Next.js docs recommend Serwist for offline support.

> **TURBOPACK NOTE (updated 2026-05)**: Serwist 9.x is now **compatible with Turbopack** for production builds — the `--webpack` flag is **no longer required**. Only `@ducanh2912/next-pwa` (legacy) still needs `--webpack`. Dev mode disables the SW automatically (`disable: NODE_ENV === 'development'`); for local PWA testing, build + start.
>
> Optional: `@serwist/turbopack` package adds `rebuildOnChange` for dev-mode SW rebuilds when source changes — only needed if you actively iterate on SW code in dev.
>
> **Serwist 10 status**: Preview releases exist (10.0.0-preview.14, Sep 2025) but no stable release as of May 2026. Serwist 10 will require Next.js 15+ and introduces `SerwistProvider` wrapping in layout, `useSerwist` hook, and framework-specific imports (`virtual:serwist/react`). Monitor for stable release — when it lands, migration involves adding `SerwistProvider` wrapper and switching to configurator mode.

```bash
pnpm add @serwist/next serwist
```

> Single `serwist` package replaces `@serwist/precaching` + `@serwist/sw`. The new API uses the `Serwist` class with `addEventListeners()` instead of the old `installSerwist()` function.

```ts
// next.config.ts (Next.js 16 prefers TS config)
import withSerwistInit from '@serwist/next'
import type { NextConfig } from 'next'

const withSerwist = withSerwistInit({
  swSrc: 'app/sw.ts',
  swDest: 'public/sw.js',
  cacheOnNavigation: true,
  reloadOnOnline: true,
  disable: process.env.NODE_ENV === 'development',
})

const nextConfig: NextConfig = { reactStrictMode: true }
export default withSerwist(nextConfig)
```

```ts
// app/sw.ts — current Serwist API (class-based)
import { defaultCache } from '@serwist/next/worker'
import type { PrecacheEntry, SerwistGlobalConfig } from 'serwist'
import { Serwist } from 'serwist'

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined
  }
}
declare const self: ServiceWorkerGlobalScope

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: defaultCache,
  fallbacks: {
    entries: [
      { url: '/offline', matcher: ({ request }) => request.destination === 'document' },
    ],
  },
})

serwist.addEventListeners()
```

Create `app/offline/page.tsx` — shown when navigation fails with no cache. Keep it static, no wallet connection required. **CryptoDuels-specific**: offline page should explain "Conexión perdida — tu duelo activo está protegido on-chain" with a link to retry. Never imply funds are at risk.

### Configurator Mode (preferred for Turbopack + prerendering)

Serwist also ships an alternative integration via `serwist.config.js`. Unlike `withSerwistInit` (which hooks into the webpack lifecycle and runs before prerendering finishes), configurator mode runs **after** Next.js has finished prerendering — so all SSG routes are correctly captured in the precache manifest. It is also bundler-agnostic (works with both webpack and Turbopack without any flags).

```js
// serwist.config.js — placed at project root alongside next.config.ts
// @ts-check
import { spawnSync } from 'node:child_process'
import { serwist } from '@serwist/next/config'

// Revision pins the offline fallback page in the precache. Use git SHA
// or a content hash. crypto.randomUUID() as fallback (no-git environments).
const revision =
  spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf-8' }).stdout?.trim() ??
  crypto.randomUUID()

export default await serwist({
  swSrc: 'app/sw.ts',
  swDest: 'public/sw.js',
  additionalPrecacheEntries: [{ url: '/offline', revision }],
  // precachePrerendered: true, // default — set false to skip
})
```

When using configurator mode, `next.config.ts` no longer needs `withSerwistInit` — remove it to avoid double-processing:

```ts
// next.config.ts — plain config, no Serwist wrapper
import type { NextConfig } from 'next'
const nextConfig: NextConfig = { reactStrictMode: true }
export default nextConfig
```

Configurator mode (`serwist.config.js`) is now the **preferred approach** — it works with both webpack and Turbopack without flags, runs after prerendering (accurate SSG precaching), and is bundler-agnostic. `withSerwistInit` remains fully supported and is simpler for existing setups. CryptoDuels should migrate to configurator mode when adding PWA: it's the future direction Serwist is moving toward.

**Configurator mode prerequisites:** additional packages `concurrently`, `esbuild`, `@serwist/cli` are required. Update `package.json` scripts: `"dev": "concurrently 'serwist build --watch' 'next dev'"`, `"build": "next build && serwist build"`.

### Prerequisites

Configurator mode requires additional packages:

```bash
pnpm add -D concurrently esbuild @serwist/cli
```

Update `package.json` scripts:

```json
{
  "scripts": {
    "dev": "concurrently 'serwist build --watch' 'next dev'",
    "build": "next build && serwist build"
  }
}
```

### Optional: Client-side update UX (`@serwist/window`)

For a "new version available" prompt when SW updates land (useful for live tournaments where players keep tabs open for hours):

```ts
// app/_components/sw-register.tsx — 'use client'
import { Serwist } from '@serwist/window'

const sw = new Serwist('/sw.js', { scope: '/' })
sw.addEventListener('waiting', () => {
  // Toast: "Nueva versión disponible. Recargar?"
  if (confirm('Nueva versión disponible. Recargar?')) {
    sw.messageSkipWaiting()
    location.reload()
  }
})
sw.register({ immediate: false })
```

## 5. Viewport & Touch

```tsx
// app/layout.tsx — viewport export (Next.js 16 App Router)
export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,     // prevent accidental zoom during game taps
  userScalable: false,
  viewportFit: 'cover', // safe-area-inset for notch devices
}
```

```css
/* globals.css */
* { touch-action: manipulation; }          /* prevent double-tap zoom */
body { overscroll-behavior: none; }        /* prevent pull-to-refresh */

.game-area {
  padding-top: env(safe-area-inset-top);
  padding-bottom: env(safe-area-inset-bottom);
  padding-left: env(safe-area-inset-left);
  padding-right: env(safe-area-inset-right);
}
```

> **CryptoDuels convention**: use Tailwind `min-h-[100dvh]` (dynamic viewport height) — NEVER `h-screen` or `min-h-screen`. iOS Safari address-bar collapse breaks `100vh` mid-duel and pushes the result reveal off-screen. `100dvh` accounts for the live viewport. This is enforced project-wide (see CLAUDE.md frontend conventions).
>
> **svh/dvh nuance (Baseline 2026, 95% browser coverage)**: `dvh` recalculates on every toolbar expand/collapse — correct for live containers (game board, overlay) but adds layout jitter on static hero sections. For those, `svh` (small viewport = toolbars visible) is safer. CryptoDuels rule: **`dvh` for interactive game containers**, **`svh` for static landing/hero sections**. Always provide a `vh` fallback for the 5% tail:
> ```css
> .hero { min-height: 100vh; min-height: 100svh; }   /* static */
> .game-board { min-height: 100dvh; }                 /* live container */
> ```

## 6. Mobile Game UX

| Concern | Desktop | Mobile change |
|---------|---------|---------------|
| Tap targets | 36px+ | 48px minimum (WCAG 2.5.8) |
| Hover states | Used for feedback | Remove — use `:active` instead |
| Animations | Full | Respect `prefers-reduced-motion` |
| Orientation | Either | Lock to portrait via manifest `orientation: 'portrait'` |
| Font size | Any | Min 16px inputs — prevents iOS auto-zoom |
| Game result reveal | Mouse click | Large tap zone, haptic feedback via `navigator.vibrate` |

## 7. React Native Roadmap

Move to React Native when PWA is not enough:

| Trigger | Why RN is needed |
|---------|-----------------|
| Push notifications on iOS < 16.4 | Web Push not available in older iOS PWAs (iOS 16.4+ supports it via installed PWA) |
| Native Ronin Wallet deep links | Ronin Waypoint React Native SDK (`@sky-mavis/waypoint-native` v0.2.x) |
| App Store / Google Play presence | Trusted Web Activity (Play) or full RN build (App Store) |
| Camera / biometric auth | Native APIs unavailable in PWA |

**Ronin Waypoint React Native SDK** (`@sky-mavis/waypoint-native` v0.2.x): supports sign-in, keyless wallet, ERC-20 transfers, contract calls, message signing, typed data signing. Requires Client ID from Ronin Developer Console (**Ronin Services → Waypoint Account Service → CLIENT ID**) and a registered deep link redirect URI (e.g., `cryptoduels://callback`). Min Android SDK 24, iOS 13+. Configuration: `waypointOrigin: "https://waypoint.roninchain.com"`, `chainId: 2020` (mainnet) / `2021` (Saigon testnet). Also available as native SDKs: Android, iOS, Unity, Web.

## 8. Gotchas

| Gotcha | Detail |
|--------|--------|
| iOS PWA push notifications | Only for home screen installs on iOS 16.4+. Not available in Safari browser tab. |
| Service worker scope | `sw.js` must be at root (`/sw.js`) to control all routes. `swDest: 'public/sw.js'` is correct. |
| Manifest caching | Browsers cache manifests aggressively. Test installs in incognito. |
| `standalone` hides URL bar | Expected. Users lose browser back button — implement in-app navigation. |
| Turbopack + Serwist in dev | Disable SW in development (`process.env.NODE_ENV === 'development'`). PWA features test in production build only. **Production build with Turbopack works as of Serwist 9.x** — no `--webpack` flag needed. |
| iOS LRU cache eviction | Safari evicts PWA storage under device pressure (least-recently-used). **Never trust the SW cache as the source of truth for game state** — always re-fetch duel state from the chain or worker on resume. CryptoDuels: balances and duel history live on-chain, so this is safe by default. |
| `Cache-Control: no-store` blocks SW caching | If your Next.js routes ship `no-store`, runtime caching can't store them. Audit response headers when offline-first behavior breaks. |
| Service worker headers | Vercel auto-serves `/sw.js` correctly. Self-hosted: ensure `Service-Worker-Allowed: /` header if SW lives outside root. |
| `updateViaCache: "none"` | Recommended on the registration so the browser doesn't cache `sw.js` itself — guarantees users get the new SW within minutes of deploy. |

## 9. Anti-Patterns

| Anti-Pattern | Correct Approach |
|--------------|-----------------|
| Using `next-pwa` (shadowwalker) | Use `@serwist/next` — `next-pwa` is unmaintained, webpack-only |
| Adding `--webpack` to build script for Serwist | No longer needed in Serwist 9.x — Turbopack production builds work natively |
| `installSerwist()` from `@serwist/sw` | Use `new Serwist({...}).addEventListeners()` from `serwist` (single package) |
| Importing `defaultCache` from `@serwist/next/browser` | Correct path is `@serwist/next/worker` |
| `maximumScale` omitted | Always set to prevent accidental pinch-zoom mid-game |
| No offline fallback page | Always define `/offline` route — blank screens break user trust |
| Enabling SW in development | SW caches aggressively — disable in dev, test in `next build && next start` |
| `user-scalable: yes` on inputs | iOS auto-zooms on inputs with font-size < 16px — set min font-size 16px |
| `h-screen` / `min-h-screen` on game containers | Use `min-h-[100dvh]` — `100vh` breaks during iOS Safari address-bar collapse |
| Trusting SW cache as game state source | iOS LRU eviction can drop the cache silently — always re-validate against chain/worker on resume |
| Using Lighthouse PWA audit for installability | Lighthouse PWA category is deprecated by Chrome — use DevTools Application panel → Installability tab instead |

## 10. Push Notifications for Matchmaking

### Use Case

Notify the player when an opponent is found while the browser tab is in the background — "Oponente encontrado".

### Permission Timing (CRITICAL)

`Notification.permission === "denied"` is **IRREVERSIBLE** — the user must manually re-enable in browser settings. NEVER request permission on page load.

| Moment | Action |
|--------|--------|
| Page load | Do NOT request permission |
| First matchmaking queue entry | Show contextual prompt: "Quieres recibir notificaciones cuando encontremos un oponente?" → then `Notification.requestPermission()` |
| Already granted | Skip prompt, notify directly |
| Already denied | Show in-app banner explaining how to re-enable in settings |

### Implementation

```typescript
// Request at the RIGHT moment — first queue join
async function requestNotificationPermission(): Promise<boolean> {
  if (!("Notification" in window)) return false;
  if (Notification.permission === "granted") return true;
  if (Notification.permission === "denied") return false; // irreversible

  const result = await Notification.requestPermission();
  return result === "granted";
}

// Show notification via Service Worker (persists even if tab closes)
async function notifyMatchFound(gameType: string, tier: string) {
  const reg = await navigator.serviceWorker.ready;
  await reg.showNotification("Oponente encontrado", {
    body: `Tu duelo de ${gameType} (${tier}) esta listo`,
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: "match-found",       // deduplicates — only one "match-found" at a time
    renotify: true,           // vibrate even if replacing existing tag
    requireInteraction: true, // don't auto-dismiss
    data: { url: "/lobby" },  // for click handler in SW
  });
}
```

```typescript
// In service worker (sw.ts) — handle notification click
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url ?? "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((clients) => {
      // Focus existing tab if open, otherwise open new
      const existing = clients.find((c) => c.url.includes(url));
      if (existing) return existing.focus();
      return self.clients.openWindow(url);
    }),
  );
});
```

### Platform Notes

| Platform | Support |
|----------|---------|
| Chrome / Edge / Firefox (desktop + Android) | Full support |
| Safari macOS 12.1+ | Full support |
| iOS Safari (browser tab) | NOT supported — notifications only work in installed PWA |
| iOS Safari (installed PWA, 16.4+) | Supported — must request permission after user gesture |

### Anti-Patterns

| Anti-Pattern | Correct |
|--------------|---------|
| Request permission on page load | Request on first matchmaking queue entry |
| Use `new Notification()` directly | Use `ServiceWorkerRegistration.showNotification()` — works in background |
| Skip `tag` option | Always use `tag: "match-found"` to prevent notification spam |
| Ignore denied state | Show in-app fallback explaining how to re-enable |

---

## 11. Reference Map

| Skill | When to use |
|-------|-------------|
| `core-web-vitals` | Measuring LCP, INP, CLS on mobile — PWA installs hurt if Lighthouse score is low |
| `framer-motion-game-animations` | Animation performance on mobile, `will-change`, GPU compositing |
| `web-design-guidelines` | Touch target sizing, spacing, contrast ratios for mobile game UI |
| `nextjs16-skills` | App Router layout, viewport export, metadata API |
| `accessibility` | WCAG 2.5.8 (48px touch targets), focus management for installed PWA |

---

> Verificado: 2026-06-17 — Serwist 9.5.11 (May 2026, latest stable), API class-based (`new Serwist().addEventListeners()`), Configurator Mode (`serwist.config.js`) preferred approach with `await` syntax, `@serwist/cli` + `concurrently` + `esbuild` prereqs, Serwist 10 preview status tracked, svh/dvh Baseline Widely Available (Jun 2025), iOS 26 default web app mode, Safari 18.4 Declarative Web Push + Screen Wake Lock, Lighthouse PWA audit deprecated (use DevTools), Ronin Waypoint RN SDK `@sky-mavis/waypoint-native` v0.2.x, Chrome installability criteria engagement heuristics (30s + 1 click).
