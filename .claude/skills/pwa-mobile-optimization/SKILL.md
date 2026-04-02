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

Chrome fires `beforeinstallprompt` only when all criteria pass. Missing any one disables the install prompt entirely.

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

`next-pwa` is unmaintained. **Serwist** is the maintained successor (Workbox 7 under the hood).

> **CRITICAL**: Serwist requires **webpack**, not Turbopack. Next.js 16 uses Turbopack by default. Add `--webpack` flag to builds: `"build": "next build --webpack"` in `package.json`. Dev can still use Turbopack — only the build step needs webpack for SW generation.

```bash
pnpm add @serwist/next @serwist/precaching @serwist/sw
```

```js
// next.config.mjs
import withSerwistInit from '@serwist/next'

const withSerwist = withSerwistInit({
  swSrc: 'app/sw.ts',
  swDest: 'public/sw.js',
  disable: process.env.NODE_ENV === 'development', // disable SW in dev
})

export default withSerwist({ /* next config */ })
```

```ts
// app/sw.ts
import { defaultCache } from '@serwist/next/browser'
import type { PrecacheEntry } from '@serwist/precaching'
import { installSerwist } from '@serwist/sw'

declare const self: ServiceWorkerGlobalScope & {
  __SW_MANIFEST: (PrecacheEntry | string)[] | undefined
}

installSerwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: defaultCache,
  fallbacks: { entries: [{ url: '/offline', matcher: ({ request }) => request.destination === 'document' }] },
})
```

Create `app/offline/page.tsx` — shown when navigation fails with no cache. Keep it static, no wallet connection required.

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
| iOS PWA push notifications | Only for home screen installs on iOS 16.4+. Not available in Safari browser tab. |
| Service worker scope | `sw.js` must be at root (`/sw.js`) to control all routes. `swDest: 'public/sw.js'` is correct. |
| Manifest caching | Browsers cache manifests aggressively. Test installs in incognito. |
| `standalone` hides URL bar | Expected. Users lose browser back button — implement in-app navigation. |
| Turbopack + Serwist in dev | Disable SW in development (`process.env.NODE_ENV === 'development'`). PWA features test in production build only. |

## 9. Anti-Patterns

| Anti-Pattern | Correct Approach |
|--------------|-----------------|
| Using `next-pwa` (shadowwalker) | Use `@serwist/next` — `next-pwa` is unmaintained, webpack-only |
| `maximumScale` omitted | Always set to prevent accidental pinch-zoom mid-game |
| No offline fallback page | Always define `/offline` route — blank screens break user trust |
| Enabling SW in development | SW caches aggressively — disable in dev, test in `next build && next start` |
| `user-scalable: yes` on inputs | iOS auto-zooms on inputs with font-size < 16px — set min font-size 16px |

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
