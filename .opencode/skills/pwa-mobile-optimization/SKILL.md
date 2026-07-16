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

| Phase | Approach | When |
|-------|----------|------|
| Phase 1 | PWA (installable web) | Post-MVP |
| Phase 2 | React Native + Ronin SDK | When PWA insufficient |

PWA first: "Add to Home Screen" — no app store. RN only when push (pre-iOS 16.4), native deep links, or app store needed.

## 2. Installability Criteria

| Requirement | Detail |
|-------------|--------|
| HTTPS | Mandatory (Vercel handles) |
| Manifest | `app/manifest.ts` via Next.js built-in |
| Icons | 192×192 + 512×512 PNG, maskable recommended |
| SW | Registered and active (Serwist) |
| `display` | `standalone`, `fullscreen`, or `minimal-ui` |

Chrome fires `beforeinstallprompt` when ALL criteria pass. **Chromium-only** (Chrome, Edge, Opera, Brave). Firefox: no auto-prompt. iOS: manual Share → Add to Home.

> **iOS 26 (2026)**: every home screen site opens as web app by default. Safari 18.4: Declarative Web Push + Screen Wake Lock. Still no auto-install on iOS.

### Richer install dialog (Android)
Add `description` + `screenshots[]` to manifest for app-store-style install dialog.

```ts
// app/manifest.ts
screenshots: [
  { src: '/screenshots/lobby.png', sizes: '1080x1920', type: 'image/png', form_factor: 'narrow' },
  { src: '/screenshots/duel.png', sizes: '1080x1920', type: 'image/png', form_factor: 'narrow' },
],
```

## 3. Manifest Setup

```ts
// app/manifest.ts
import type { MetadataRoute } from 'next'
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'CryptoDuels',
    short_name: 'CryptoDuels',
    description: '1v1 on-chain duels on Ronin.',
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

No `<link rel="manifest">` needed — Next.js injects it.

## 4. Service Worker — Serwist

`next-pwa` is unmaintained. **Serwist** is the maintained successor (Workbox 7+).

> **Turbopack**: Serwist 9.x compatible — no `--webpack` flag needed. Dev mode auto-disables SW.
> **Serwist 10**: Preview releases exist (10.0.0-preview.14) but no stable release as of Jul 2026. Will require `SerwistProvider` wrapper. Monitor for stable.

```bash
pnpm add @serwist/next serwist
```

### Configurator Mode (preferred)

`serwist.config.js` — runs AFTER prerendering (accurate SSG precaching), bundler-agnostic.

```js
// serwist.config.js
import { spawnSync } from 'node:child_process'
import { serwist } from '@serwist/next/config'

const revision = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf-8' }).stdout?.trim() ?? crypto.randomUUID()

export default await serwist({
  swSrc: 'app/sw.ts',
  swDest: 'public/sw.js',
  additionalPrecacheEntries: [{ url: '/offline', revision }],
})
```

```ts
// next.config.ts — plain, no Serwist wrapper
import type { NextConfig } from 'next'
const nextConfig: NextConfig = { reactStrictMode: true }
export default nextConfig
```

**Scripts**: `"dev": "concurrently 'serwist build --watch' 'next dev'"`, `"build": "next build && serwist build"`.

**Prereqs**: `concurrently`, `esbuild`, `@serwist/cli`.

### SW registration

```ts
// app/sw.ts
import { defaultCache } from '@serwist/next/worker'
import { Serwist } from 'serwist'

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: defaultCache,
  fallbacks: {
    entries: [{ url: '/offline', matcher: ({ request }) => request.destination === 'document' }],
  },
})
serwist.addEventListeners()
```

Create `app/offline/page.tsx` — **CryptoDuels-specific**: "Conexión perdida — tu duelo activo está protegido on-chain". Never imply funds at risk.

### Optional: version update UX

```ts
// app/_components/sw-register.tsx — 'use client'
import { Serwist } from '@serwist/window'
const sw = new Serwist('/sw.js', { scope: '/' })
sw.addEventListener('waiting', () => {
  // Toast: "Nueva versión disponible. Recargar?"
  sw.messageSkipWaiting()
  location.reload()
})
sw.register({ immediate: false })
```

## 5. Viewport & Touch

```tsx
// app/layout.tsx
export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
}
```

```css
* { touch-action: manipulation; }
body { overscroll-behavior: none; }
.game-area { padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
```

> **svh/dvh (Baseline 2026, 95% coverage)**: `dvh` for interactive game containers, `svh` for static landing/hero. Always provide `vh` fallback for 5% tail.

## 6. Mobile Game UX

| Concern | Mobile |
|---------|--------|
| Tap targets | 48px minimum (WCAG 2.5.8) |
| Hover | Remove — use `:active` |
| Font size | Min 16px inputs (prevents iOS auto-zoom) |
| Orientation | Portrait via manifest |
| Result reveal | Large tap zone + `navigator.vibrate` |

## 7. React Native Roadmap

Move to RN when: push notifications (iOS < 16.4), native Ronin Wallet deep links, app store presence, camera/biometric auth.

**Ronin Waypoint RN SDK** (`@sky-mavis/waypoint-native` v0.2.x): sign-in, keyless wallet, ERC-20 transfers, contract calls. Min Android SDK 24, iOS 13+.

## 8. Gotchas

| Gotcha | Detail |
|--------|--------|
| iOS push | Only for home screen installs on iOS 16.4+ |
| SW scope | `sw.js` at root to control all routes |
| Manifest caching | Browsers cache aggressively — test in incognito |
| `standalone` | Hides URL bar — implement in-app navigation |
| iOS LRU eviction | Safari evicts storage under pressure. Never trust SW cache as game state source. |
| `Cache-Control: no-store` | Blocks SW caching — audit when offline breaks |
| `updateViaCache: "none"` | Recommended on registration |
| Lighthouse PWA audit | Deprecated — use DevTools Application → Installability tab |

## 9. Push Notifications

**Permission timing (CRITICAL)**: `denied` is IRREVERSIBLE. NEVER request on page load.

| Moment | Action |
|--------|--------|
| Page load | Do NOT request |
| First queue entry | Contextual prompt → `Notification.requestPermission()` |
| Already granted | Skip prompt |
| Already denied | In-app banner explaining how to re-enable |

```typescript
async function notifyMatchFound(gameType: string, tier: string) {
  const reg = await navigator.serviceWorker.ready;
  await reg.showNotification("Oponente encontrado", {
    body: `Tu duelo de ${gameType} (${tier}) esta listo`,
    icon: "/icon-192.png",
    tag: "match-found",
    renotify: true,
    requireInteraction: true,
    data: { url: "/lobby" },
  });
}

// SW handler
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url ?? "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((clients) => {
      const existing = clients.find((c) => c.url.includes(url));
      if (existing) return existing.focus();
      return self.clients.openWindow(url);
    }),
  );
});
```

### Platform Support
| Platform | Support |
|----------|---------|
| Chrome/Edge/Firefox | Full |
| Safari macOS 12.1+ | Full |
| iOS Safari (browser) | NOT supported |
| iOS Safari (installed PWA 16.4+) | Supported |

## 10. Anti-Patterns

| Anti-Pattern | Correct |
|--------------|---------|
| Using `next-pwa` | Use `@serwist/next` |
| `--webpack` flag for Serwist | No longer needed (Serwist 9.x) |
| `installSerwist()` | `new Serwist().addEventListeners()` |
| `maximumScale` omitted | Always set to 1 |
| No offline fallback | Always define `/offline` route |
| SW in development | Disable in dev |
| Trusting SW cache as game state | Always re-validate against chain/worker |

> **Serwist 9.5.11** (2026-05-03): added `"use client"` to `index.react.tsx` (RSC imports safe), added `BackgroundSyncQueue` from `serwist` for offline request queuing. No 10.x stable yet.
>
> Verificado: 2026-07-16 — Serwist 9.5.11 (latest stable, no 10.x stable), Configurator Mode preferred, svh/dvh Baseline 95%, iOS 26 default web app mode, Ronin Waypoint RN SDK v0.2.x.
