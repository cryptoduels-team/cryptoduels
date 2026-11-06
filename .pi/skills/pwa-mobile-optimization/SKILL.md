---
name: pwa-mobile-optimization
description: >-
  PWA setup for CryptoDuels on Next.js 16.3+ App Router with Serwist 9.5+ (Configurator Mode). Web app manifest with Manifest Hints, service worker, installability criteria, Push Notifications (Push API + VAPID subscription), viewport and touch
  optimization for mobile gaming, offline fallback page, and roadmap
  toward React Native + Ronin Wallet mobile.
  Triggers on PWA, manifest, service worker, mobile, installable,
  offline, viewport, touch, Serwist, SerwistProvider, @serwist/next/react, push notification, push api, VAPID, manifest hints.
trigger: "cuando se optimiza para mobile o se configura PWA"
scope: frontend
auto_invoke:
  - "Setting up PWA for mobile users"
  - "Configuring web app manifest"
  - "Optimizing touch interactions for mobile gaming"
  - "Adding PWA metadata to Next.js"
  - "Configuring Serwist service worker"
  - "Setting up SerwistConfigurator with Next.js"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/manifest*"
    - "**/sw.ts"
    - "**/sw.js"
    - "**/next.config*"
    - "**/app/layout*"
    - "**/serwist.config*"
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
| SW | Registered and active (Serwist via `SerwistProvider`) |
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

### PWA metadata (layout.tsx)
Add `applicationName`, `appleWebApp`, `openGraph`, `twitter` metadata for full PWA polish. Next.js automatically injects appropriate meta tags:

```ts
// app/layout.tsx (imports)
import type { Metadata } from 'next'

export const metadata: Metadata = {
  applicationName: 'CryptoDuels',
  title: { default: 'CryptoDuels', template: '%s - CryptoDuels' },
  description: '1v1 on-chain duels on Ronin.',
  appleWebApp: { capable: true, statusBarStyle: 'default', title: 'CryptoDuels' },
  formatDetection: { telephone: false },
  openGraph: { type: 'website', siteName: 'CryptoDuels', title: { default: 'CryptoDuels', template: '%s - CryptoDuels' }, description: '1v1 on-chain duels on Ronin.' },
  twitter: { card: 'summary', title: { default: 'CryptoDuels', template: '%s - CryptoDuels' }, description: '1v1 on-chain duels on Ronin.' },
}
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

### Manifest Hints (Browser Optimization)

Manifest Hints are browser signals that improve PWA installability and behavior. Modern browsers use them to show richer install dialogs, auto-open the PWA, and optimize caching. Source: [MDN — Manifest hints](https://developer.mozilla.org/en-US/docs/Web/Manifest), [Web.dev — Manifest hints](https://web.dev/articles/manifest-hints)

| Hint | Purpose | Example |
|------|---------|---------|
| `screenshots` | App-store-style install dialog | `[{ src: "/screenshots/lobby.png", sizes: "1080x1920", type: "image/png", form_factor: "narrow" }]` |
| `categories` | App store categorization | `["games", "entertainment"]` |
| `prefer_related_applications` | Defer to native app if installed | `true` (when RN phase is live) |
| `icons` with `purpose: "maskable"` | Safe icon rendering on all launchers | `"purpose": "maskable"` |
| `serviceworker` | Explicit SW declaration (Chrome 123+) | `[{ "src": "/sw.js", "scope": "/" }]` |
| `orientation` | Preferred screen orientation | `"portrait"` |
| `background_color` | Splash screen background | `"#0a0a0f"` |
| `theme_color` | Browser UI chrome color | `"#6d28d9"` |

The `serviceworker` manifest hint is the only one that matters technically — it lets the browser find your service worker without relying on the manifest's URL. Useful when the manifest lives at a different origin or path. For CryptoDuels (manifest route and SW in `public/`, same origin) it's not required but can improve installability in edge cases.

## 4. Service Worker — Serwist 9.5+

`next-pwa` is unmaintained. **Serwist** is the maintained successor (Workbox 7+).

> **Serwist 9.5.13** (2026-10-12): patch release (npm registry [verified](https://registry.npmjs.org/-/package/@serwist/next/dist-tags)). No documented API changes vs 9.5.12. Source: [Serwist releases](https://github.com/Serwist/serwist/releases)
>
> **Serwist 10**: Preview 10.0.0-preview.14 available — no stable release as of Oct 2026. Will require `SerwistProvider` wrapper (already current practice). Monitor for stable.

```bash
pnpm add -D @serwist/next serwist @serwist/cli esbuild concurrently
```

### Configurator Mode (recommended)

Configurator mode is now the **preferred** setup for Serwist with Next.js — it unbundles from webpack/Turbopack internals, runs an external build step after prerendering (accurate SSG precaching), and works with both bundlers. Source: [Serwist docs — Configurator mode](https://serwist.pages.dev/docs/next/config)

`serwist.config.js` — runs AFTER prerendering (accurate SSG precaching), bundler-agnostic.

```js
// serwist.config.js
import { spawnSync } from "node:child_process";
import { serwist } from "@serwist/next/config";

// Optional revision helps version cached pages.
const revision = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf-8" }).stdout ?? crypto.randomUUID();

export default serwist({
  swSrc: "app/sw.ts",
  swDest: "public/sw.js",
  additionalPrecacheEntries: [{ url: "/offline", revision }],
});
```

```ts
// next.config.ts — plain, no Serwist wrapper
import type { NextConfig } from 'next'
const nextConfig: NextConfig = { reactStrictMode: true }
export default nextConfig
```

**Scripts**: `"dev": "concurrently 'serwist build --watch' 'next dev'"`, `"build": "next build && serwist build"`.

**Prereqs**: `concurrently`, `esbuild`, `@serwist/cli`.

**Gitignore**: add `public/sw*` (generated service worker files).

### SW template (with type declarations)

The service worker must include lib references and the global type declaration for `__SW_MANIFEST` to work correctly with TypeScript:

```ts
// app/sw.ts
/// <reference lib="esnext" />
/// <reference lib="webworker" />
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { defaultCache } from "@serwist/next/worker";
import { Serwist } from "serwist";

// REQUIRED: declare the injectionPoint for TypeScript type safety.
declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: defaultCache,
  fallbacks: {
    entries: [
      { url: "/offline", matcher: ({ request }) => request.destination === "document" },
    ],
  },
});
serwist.addEventListeners();
```

### SerwistProvider (official registration)

Wrap your layout to register the SW and handle updates. This is the **official** Serwist Next.js approach per the docs:

```ts
// app/layout.tsx
import { SerwistProvider } from '@serwist/next/react'

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <head />
      <body>
        <SerwistProvider swUrl="/sw.js" disable={process.env.NODE_ENV === "development"}>
          {children}
        </SerwistProvider>
      </body>
    </html>
  )
}
```

`SerwistProvider` auto-handles:
- SW registration with `updateViaCache: "none"` (recommended)
- `waiting` event → skip-waiting message
- Dev mode disable flag
- Unregister on unmount (SSR safety)

Source: [Serwist docs — Next.js getting started](https://serwist.pages.dev/docs/next/getting-started)

### Optional: custom update UX

If you want a custom toast instead of auto-reload, use Serwist's `SerwistProvider` with manual handling:

```tsx
// app/_components/sw-update-cta.tsx — 'use client'
import { useEffect, useState } from 'react'

let deferredPrompt: BeforeInstallPromptEvent | null = null

export function SWUpdateCTA() {
  const [updateAvailable, setUpdateAvailable] = useState(false)

  useEffect(() => {
    // Listen for controller change (new SW activated)
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      setUpdateAvailable(true)
    })

    // Capture beforeinstallprompt for custom install button
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault()
      deferredPrompt = e as unknown as BeforeInstallPromptEvent
    })

    return () => {
      window.removeEventListener('beforeinstallprompt', () => {})
    }
  }, [])

  if (!updateAvailable) return null

  return (
    <button onClick={() => {
      // Toast: "Nueva versión disponible. Recargando..."
      window.location.reload()
    }}>
      Nueva versión disponible
    </button>
  )
}
```

Install prompt button (Android):

```tsx
<button onClick={() => deferredPrompt?.prompt()}>
  Instalar app
</button>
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
  themeColor: '#6d28d9',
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
| Ronin Waypoint → Ronin Stash (Privy) | Waypoint deprecated; Ronin Stash by Sep 30 2026. tanto-widget v0.0.5+ bundles Ronin Stash support.
| SW path | `public/sw.js` (Serwist-generated) controls all routes under its scope |
| Manifest caching | Browsers cache aggressively — test in incognito |
| `standalone` | Hides URL bar — implement in-app navigation |
| iOS LRU eviction | Safari evicts storage under pressure. Never trust SW cache as game state source. |
| `Cache-Control: no-store` | Blocks SW caching — audit when offline breaks |
| `updateViaCache: "none"` | Default on SerwistProvider registration (correct) |
| Lighthouse PWA audit | Deprecated — use DevTools Application → Installability tab |
| Dev mode SW | Use `SerwistProvider` `disable` prop — never install SW manually in dev |
| Turbopack precaching | Configurator mode precaches prerendered routes automatically — no extra config needed |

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

### Push Subscription (Push API + VAPID)

Push notifications require the full Push API lifecycle — not just showing notifications, but subscribing the client to the push service and storing the `PushSubscription` on the server (with VAPID authentication). Source: [Chrome Dev — Push Notifications](https://developer.chrome.com/docs/web-platform/push), [MDN — Push API](https://developer.mozilla.org/en-US/docs/Web/API/Push_API)

```typescript
// app/_components/push-subscribe.tsx — 'use client'
import { useEffect, useState } from 'react'

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? ''

export function PushSubscribeButton() {
  const [subscribed, setSubscribed] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function subscribe() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      setError('Push notifications not supported')
      return
    }

    try {
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: VAPID_PUBLIC_KEY,
      })

      // Send PushSubscription to server for storage
      const subJson = sub.toJSON()
      await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(subJson),
      })

      setSubscribed(true)
    } catch (err) {
      setError('Suscripción fallida')
    }
  }

  if (error) return <span className="text-red-500 text-sm">{error}</span>
  if (subscribed) return null // Already subscribed

  return (
    <button onClick={subscribe} className="text-sm underline">
      Activar notificaciones de duelos
    </button>
  )
}
```

Server-side (example handler):

```typescript
// app/api/push/subscribe/route.ts
import { NextResponse } from 'next/server'

export async function POST(req: Request) {
  const sub = await req.json()
  // Store sub.endpoint, sub.keys.p256dh, sub.keys.auth in DB
  // Associated with the authenticated player's account
  return NextResponse.json({ ok: true })
}
```

VAPID key generation (one-time setup):

```bash
# Generate VAPID key pair (save PRIVATE key securely, deploy PUBLIC key as env var)
npx web-push generate-vapid-keys
```

> **CryptoDuels context**: Push notifications for duel results are relevant for players who have the PWA installed but have switched tabs. Use the `tag` field to deduplicate (one notification per duel type). Server-side: batch notifications to avoid spamming users with VAPID rate limits (Google FCM: ~500 concurrent connections per API key).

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
| Manual SW registration | Use `SerwistProvider` from `@serwist/next/react` |

> **Serwist 9.5.13** (2026-10-12): patch release. No documented API changes vs 9.5.12.
>
> Actualizado 2026-11-05: Serwist **9.5.13** es el latest en npm (GitHub releases publica 9.5.12); proyecto: `serwist ^9.5.12` + `@serwist/next ^9.5.13` [verified] https://registry.npmjs.org/serwist. Serwist 9.5.12 migro a TypeScript Go compiler (TS 7) [verified] https://github.com/serwist/serwist/releases/tag/serwist%409.5.12. Next.js latest 16.4.5 (2026-11-03, security-only) [verified] https://github.com/vercel/next.js/releases/tag/v16.4.5.

> Verificado: 2026-10-12 — Serwist 9.5.13 (latest stable), Serwist 10 preview releases exist (10.0.0-preview.14), Configurator Mode preferred (bundler-agnostic, accurate SSG precaching), SerwistProvider from @serwist/next/react, `/// <reference lib="webworker">` required in sw.ts, PWA metadata recommended in layout.tsx, dvh/svh Baseline 95%+, iOS 26 default web app mode, Ronin Stash (Privy) Waypoint→Stash migration deadline Sep 30 2026, Next.js 16.3+ manifest route unchanged, Manifest Hints standard (screenshots, categories, serviceworker, maskable icons), Push Notifications full cycle (Push API + VAPID subscription → server storage → server send), Web Push Protocol (VAPID auth, encryption with p256dh/auth keys, FCM endpoint), Next.js 16.4.0 compat: [unverified — no Serwist docs confirm; check before bumping].