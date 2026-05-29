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
| Service Worker | Registered and active, AND must include a `fetch` event listener. Chrome requires both for the install prompt. Serwist handles both automatically. |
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
  shortcuts: [
    { name: 'Nuevo duelo', url: '/lobby', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
    { name: 'Mi perfil', url: '/profile', icons: [{ src: '/icon-192.png', sizes: '192x192' }] },
  ],
  }
}
```

`shortcuts` appear in the long-press/right-click app icon context menu on Android Chrome and desktop. They're free UX wins — native app parity with zero effort.

No `<link rel="manifest">` needed — Next.js injects it automatically from `app/manifest.ts`.

### Detecting if the native app is already installed

When React Native ships (Phase 2 roadmap), suppress the PWA install prompt if the native app is already installed:

```ts
async function shouldShowInstallPrompt(): Promise<boolean> {
  if ('getInstalledRelatedApps' in navigator) {
    const related = await (navigator as any).getInstalledRelatedApps()
    if (related.length > 0) return false // native app found
  }
  return true
}
```

Register the native app in `manifest.ts` → `related_applications` + `prefer_related_applications: false` (keep PWA as default until you explicitly flip it).

## 4. Service Worker — Serwist

`next-pwa` is unmaintained. **Serwist** is the maintained successor (Workbox 7+ under the hood). Official Next.js docs recommend Serwist for offline support.

> **TURBOPACK NOTE (updated 2026-05)**: Next.js 16 defaults to Turbopack for both `dev` and `build`, but **`@serwist/next` still requires webpack**. Update `package.json` scripts:
> ```json
> "dev": "next dev --turbopack",
> "build": "next build --webpack"
> ```
> If you want a full Turbopack pipeline (dev + build), use **`@serwist/turbopack`** (a separate package, `pnpm add @serwist/turbopack`). Dev mode still disables the SW automatically (`disable: NODE_ENV === 'development'`); for local PWA testing, build + start.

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

### Configurator Mode (CLI-based, accurate SSG precaching)

Serwist also ships a CLI-driven integration via `serwist.config.js` + `@serwist/cli`. Unlike `withSerwistInit` (which hooks into the webpack lifecycle and runs before prerendering finishes), this mode runs the SW bundle step **after** Next.js has finished prerendering — so all SSG routes are correctly captured in the precache manifest. It does not rely on Next.js's bundler at all, making it compatible with both webpack and Turbopack build pipelines.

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

export default serwist({
  swSrc: 'app/sw.ts',
  swDest: 'public/sw.js',
  additionalPrecacheEntries: [{ url: '/offline', revision }],
})
```

When using configurator mode, `next.config.ts` no longer needs `withSerwistInit` — remove it to avoid double-processing:

```ts
// next.config.ts — plain config, no Serwist wrapper
import type { NextConfig } from 'next'
const nextConfig: NextConfig = { reactStrictMode: true }
export default nextConfig
```

> **Which to use?** `withSerwistInit` is simplest for existing webpack setups and remains fully supported. Configurator mode (`@serwist/cli`) is preferred when you want accurate SSG precaching or a bundler-independent CI pipeline. For a full Turbopack dev+build pipeline, use `@serwist/turbopack`. CryptoDuels is currently on `withSerwistInit` + `--webpack` for builds — no migration needed until you hit a precaching gap or fully commit to Turbopack.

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
| Push notifications on iOS < 16.4 | Web Push not available in older iOS PWAs |
| Native Ronin Wallet deep links | Ronin Waypoint React Native SDK (`skymavis/waypoint-native`) |
| App Store / Google Play presence | Trusted Web Activity (Play) or full RN build (App Store) |
| Camera / biometric auth | Native APIs unavailable in PWA |

**Ronin Waypoint React Native SDK** (`@skymavis/waypoint-react-native`): supports sign-in, keyless wallet, ERC-20 transfers, contract calls, message signing. Requires Client ID from Ronin Developer Console and a registered deep link redirect URI (e.g., `cryptoduels://`). Min Android SDK 24.

## 8. Gotchas

| Gotcha | Detail |
|--------|--------|
| iOS PWA push notifications | Only for home screen installs on iOS 16.4+. Not available in Safari browser tab. **Known bug**: iOS push subscriptions expire silently after 1–2 weeks (or after ~3 notifications in some builds). `pushsubscriptionchange` is NOT supported on iOS — you cannot detect revocation passively. Workaround: check subscription validity on every app open and re-subscribe if `getSubscription()` returns `null`. See §10. |
| Service worker scope | `sw.js` must be at root (`/sw.js`) to control all routes. `swDest: 'public/sw.js'` is correct. |
| Manifest caching | Browsers cache manifests aggressively. Test installs in incognito. |
| `standalone` hides URL bar | Expected. Users lose browser back button — implement in-app navigation. |
| Turbopack + Serwist in dev | Disable SW in development (`process.env.NODE_ENV === 'development'`). PWA features test in production build only. **`@serwist/next` requires `--webpack` for `next build`** in Next.js 16 — use `next build --webpack`. For a full Turbopack pipeline, use `@serwist/turbopack` instead. |
| iOS LRU cache eviction | Safari evicts PWA storage under device pressure (least-recently-used). **Never trust the SW cache as the source of truth for game state** — always re-fetch duel state from the chain or worker on resume. CryptoDuels: balances and duel history live on-chain, so this is safe by default. |
| `Cache-Control: no-store` blocks SW caching | If your Next.js routes ship `no-store`, runtime caching can't store them. Audit response headers when offline-first behavior breaks. |
| Service worker headers | Vercel auto-serves `/sw.js` correctly. Self-hosted: ensure `Service-Worker-Allowed: /` header if SW lives outside root. |
| `updateViaCache: "none"` | Recommended on the registration so the browser doesn't cache `sw.js` itself — guarantees users get the new SW within minutes of deploy. |
| EU DMA / iOS standalone | Apple removed standalone PWA in EU (iOS 17.4, Feb 2024) then reversed after backlash (iOS 17.5+). As of 2026 EU users retain Home Screen PWA support on WebKit. However, the WebKit-only mandate stands — BrowserEngineKit remains too restrictive for any third-party engine to ship in practice. PWA capabilities on iOS are therefore entirely at Apple's discretion. This is politically volatile — monitor Apple's DMA compliance page. |
| iOS LRU + Persistent Storage | iOS Safari evicts PWA storage under device pressure. Request `navigator.storage.persist()` after notification permission is granted — Safari 17+ honors it and prevents eviction. Game state should still be re-fetched from chain/worker on resume regardless. |

## 9. Anti-Patterns

| Anti-Pattern | Correct Approach |
|--------------|-----------------|
| Using `next-pwa` (shadowwalker) | Use `@serwist/next` — `next-pwa` is unmaintained, webpack-only |
| Omitting `--webpack` from build script with `@serwist/next` | Next.js 16 defaults to Turbopack — `@serwist/next` still requires `next build --webpack`. Missing this causes a silent build failure or incorrect SW |
| `installSerwist()` from `@serwist/sw` | Use `new Serwist({...}).addEventListeners()` from `serwist` (single package) |
| Importing `defaultCache` from `@serwist/next/browser` | Correct path is `@serwist/next/worker` |
| `maximumScale` omitted | Always set to prevent accidental pinch-zoom mid-game |
| No offline fallback page | Always define `/offline` route — blank screens break user trust |
| Enabling SW in development | SW caches aggressively — disable in dev, test in `next build && next start` |
| `user-scalable: yes` on inputs | iOS auto-zooms on inputs with font-size < 16px — set min font-size 16px |
| `h-screen` / `min-h-screen` on game containers | Use `min-h-[100dvh]` — `100vh` breaks during iOS Safari address-bar collapse |
| Trusting SW cache as game state source | iOS LRU eviction can drop the cache silently — always re-validate against chain/worker on resume |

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
| iOS Safari (installed PWA, 18.4+) | Declarative Web Push available (no SW required for display) |

### Declarative Web Push (Safari 18.4+, iOS 18.4+)

Safari 18.4 introduced Declarative Web Push — push messages can specify their notification contents declaratively (JSON payload), and Safari displays the notification **without running service worker JavaScript**. The SW can still optionally intercept to customize content, but failure to show a notification is no longer a kill condition — the declarative payload acts as an automatic fallback.

**Why it exists**: Safari's ITP (Intelligent Tracking Prevention) deletes site data (including SW registrations) for sites not visited recently. Classic Web Push tied subscriptions to SW registrations, so ITP could silently invalidate subscriptions. Declarative Web Push decouples the subscription from the SW lifecycle.

**Key difference from standard Web Push**:
- Standard: `push` event fires → your SW code calls `showNotification()`. If your SW is gone (ITP), no notification.
- Declarative: Push payload contains the notification directly. Safari shows it even if SW was evicted by ITP.

For CryptoDuels, use Declarative Web Push when targeting iOS 18.4+ users — it reduces silent notification drops due to ITP. Keep standard Web Push logic for Android/desktop.

```typescript
// VAPID push payload for Declarative Web Push (server-side, sent to APNs)
// Include "web_push": 8030 and a "notification" field in the JSON body
// Standard Push API subscription + VAPID signing still required
// Reference: https://webkit.org/blog/16535/meet-declarative-web-push/
```

### iOS Push Subscription Expiration — Known Bug

**Symptom**: iOS push subscriptions silently expire after 1–2 weeks (sometimes after just 3 notifications). `getSubscription()` returns `null` mid-session. The `pushsubscriptionchange` event is not fired on iOS — there is no passive way to detect revocation.

**Root cause**: Safari/iOS can revoke a subscription due to ITP evicting the SW, storage quota pressure, or internal iOS push quota logic. No official timeline for a fix.

**Workaround for CryptoDuels**:

```typescript
// Check subscription validity on every app focus/resume
async function ensurePushSubscription(reg: ServiceWorkerRegistration): Promise<void> {
  const sub = await reg.pushManager.getSubscription()
  if (!sub) {
    // Subscription lost — re-subscribe if permission still granted
    if (Notification.permission === 'granted') {
      const newSub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: VAPID_PUBLIC_KEY,
      })
      await syncSubscriptionWithServer(newSub) // send new endpoint to worker
    }
  }
}

// Call on visibilitychange → visible
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') ensurePushSubscription(swReg)
})
```

> **CryptoDuels context**: a player leaving the matchmaking queue tab and returning 2 weeks later should still receive "oponente encontrado". Without this check, iOS silently drops the notification. Always call `ensurePushSubscription` on app resume.

### Anti-Patterns

| Anti-Pattern | Correct |
|--------------|---------|
| Request permission on page load | Request on first matchmaking queue entry |
| Use `new Notification()` directly | Use `ServiceWorkerRegistration.showNotification()` — works in background |
| Skip `tag` option | Always use `tag: "match-found"` to prevent notification spam |
| Ignore denied state | Show in-app fallback explaining how to re-enable |
| Assume iOS push subscription persists | Call `getSubscription()` on every app resume — iOS silently expires subscriptions |
| Rely on `pushsubscriptionchange` on iOS | iOS does NOT fire this event — always poll on resume instead |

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

> Verificado: 2026-05-29 — Serwist 9.5.11, API class-based (`new Serwist().addEventListeners()`). **CORRECCIÓN**: `@serwist/next` requires `--webpack` for `next build` in Next.js 16 (Turbopack default); full Turbopack path = `@serwist/turbopack`. Configurator mode runs post-prerender via `@serwist/cli` (bundler-independent, not via Next.js bundler). svh/dvh Baseline Widely Available (Jun 2025). iOS 26 default web app mode. Safari 18.4 Declarative Web Push (no SW required for display, ITP-safe) + Screen Wake Lock + `navigator.storage.persist()`. EU DMA standalone: iOS 17.4 removed → iOS 17.5+ reversed; WebKit-only restriction intact via BrowserEngineKit friction. iOS push subscription expiration bug documented (silent 1-2 week expiry, `pushsubscriptionchange` not fired on iOS) + workaround pattern. Sources: serwist.pages.dev, MDN, web.dev, webkit.org/blog/16535, mobiloud.com, magicbell.com, webscraft.org/blog/pwa-pushspovischennya-na-ios-u-2026.
