---
name: pwa-mobile-optimization
description: >-
  PWA setup for CryptoDuels on Next.js 16.4 App Router (Turbopack dev + build) with Serwist 9.5.x:
  configurator mode as the target and the classic `withSerwist` webpack mode the repo still runs,
  the Turbopack support boundary between them, web app manifest with Manifest Hints, service worker,
  installability criteria, Push Notifications (Push API + VAPID subscription), viewport and touch
  optimization for mobile gaming, offline fallback page, and roadmap
  toward React Native + Ronin Wallet mobile.
  Triggers on PWA, manifest, service worker, mobile, installable,
  offline, viewport, touch, Serwist, SerwistProvider, @serwist/next/react, configurator mode,
  withSerwist, Turbopack, sw.ts, ~offline, push notification, push api, VAPID, manifest hints.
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
    - "**/ServiceWorkerProvider*"
  priority: 50
  last_verified: 2026-11-30
---

# PWA & Mobile Optimization — CryptoDuels

> **Director decision 2026-11-19: CryptoDuels es una WEB APP, no una PWA instalable** (sin install prompt). Los icons del manifest NO son un gap deliberadamente: installability (manifest icons) queda diferida indefinidamente. El service worker se queda solo para offline fallback. Los runs de verify no deben flaggear icons ausentes como gap.

> Material de referencia extraído por presupuesto de lectura (5,000 tokens), carga solo lo que necesites:
> - `references/manifest-setup.md` — `app/manifest.ts` completo, PWA metadata, Manifest Hints (carga al configurar el manifest)
> - `references/configurator-mode.md` — comandos, `serwist.config.js`, scripts y tipos de configurator mode (carga al migrar el SW)
> - `references/service-worker-templates.md` — `src/sw.ts`, `SerwistProvider`, CTA de actualización (carga al escribir el SW)
> - `references/push-notifications.md` — Push API, VAPID, subscription y handlers (carga al implementar push)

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
| Icons | 192×192 + 512×512 PNG, maskable recommended — **hoy faltan**, ver §3 |
| SW | Registered and active (Serwist via `SerwistProvider`) |
| `display` | `standalone`, `fullscreen`, or `minimal-ui` |

Chrome fires `beforeinstallprompt` when ALL criteria pass. **Chromium-only** (Chrome, Edge, Opera, Brave). Firefox: no auto-prompt. iOS: manual Share → Add to Home.

> **No hay fuente primaria** para los cambios de instalabilidad de 2026 ni para Declarative Web Push en Safari 18.4. No los afirmes ni los diseñes: si el código depende de ellos, exige el enlace del release de WebKit/MDN antes de mergear.

Richer install dialog (`description` + `screenshots[]`) y metadata completa (`appleWebApp`, `openGraph`, `twitter`): extender `apps/web/src/shared/lib/site-metadata.ts`, nunca `layout.tsx` con client components (§4). Detalle y ejemplos: `references/manifest-setup.md`.

## 3. Manifest Setup

No `<link rel="manifest">` needed — Next.js injects it. Convención: https://nextjs.org/docs/app/api-reference/file-conventions/metadata/manifest

**Estado real del repo (2026-11-16)**: `app/manifest.ts` ya tiene `display: 'standalone'`, `start_url: '/'` y colores desde `BRAND_DARK`, pero le faltan `icons` reales (hoy solo 32×32/180×180 vía `next/og`, sin el par 192/512 maskable), `orientation` y `categories`; `public/manifest.json` es un duplicado estático (`start_url: '/lobby'`) que se borra, no se edita. Detalle, snippet completo y tabla de Manifest Hints: `references/manifest-setup.md`.

No añadas hex al manifest para «arreglar» el tema: `theme_color` y `background_color` se emiten como `<meta>`/JSON y no resuelven `var(--background)`, por eso viven como constantes TS espejo de los tokens (mismo patrón que `app/layout.tsx`). El único hint que importa técnicamente es `serviceworker` (Chrome 123+); el resto es cosmética de install dialog.

## 4. Service Worker — Serwist 9.5.x

`next-pwa` is unmaintained. **Serwist** is the maintained successor (Workbox 7+).

| Item | Value | Source |
|---|---|---|
| Latest stable | `@serwist/next` **9.6.0** | https://registry.npmjs.org/-/package/@serwist/next/dist-tags |
| Project pin | `^9.5.13`, lockfile resuelve 9.5.13 | `apps/web/package.json`, `pnpm-lock.yaml` |
| Preview | `10.0.0-preview.14` — no adoptar | dist-tags anteriores |
| Modo en el repo | classic `withSerwist` (solo webpack) | `apps/web/next.config.mjs` |
| Modo objetivo | configurator mode | https://serwist.pages.dev/docs/next/config |

Cambios 9.5.13 → 9.6.0, patch-only, sin cambio de API: 9.5.14 sube `zod` a `~4.6.7`, 9.5.15 sube `glob` a `~14.0.6`, 9.6.0 solo sube las dependencias al core `serwist` 9.6.0. Fuente: https://github.com/serwist/serwist/blob/main/packages/next/CHANGELOG.md

> El changelog de 9.5.14 atribuye la subida de `zod` a CVE-2023-54404, pero NVD marca ese CVE como **rechazado** (https://nvd.nist.gov/vuln/detail/CVE-2023-54404). Actualiza por higiene de dependencias, no porque haya un advisory vivo que explotar.

**Serwist 10 = `10.0.0-preview.14`, sigue en preview y el maintainer lo da por «seriously prolonged»** (https://github.com/serwist/serwist/issues/54). Breaking para nosotros: Node >= 20, pierde el peer dependency de `@serwist/cli` y **elimina los exports `./react` y `./config`** — eso rompe a la vez `SerwistProvider` y `serwist.config.js`. Fuente: https://registry.npmjs.org/@serwist/next/10.0.0-preview.14. Compatibilidad futura: "Serwist 10 and newer will only support Next.js 15.0.0 and above" (https://serwist.pages.dev/docs/next/turbo) — CryptoDuels corre 16.4.5, así que ese peer no es restricción. Hasta que salga estable y haya guía de migración, no se toca.

### 4.1 The Turbopack trap (leer antes de tocar next.config)

Next.js 16 ejecuta Turbopack en `dev` y en `build`. El wrapper clásico `withSerwist` es solo webpack, y Serwist lo dice en su propio código:

> "You are using '@serwist/next' with `next dev --turbopack`, but it doesn't support Turbopack." — https://github.com/serwist/serwist/blob/main/packages/next/src/index.ts

La guía oficial de getting started abre igual: *"This quick guide is meant for webpack. If you are using Turbopack, head to the Turbopack quick guide. Alternatively, see if configurator mode suits your use case more."* — https://serwist.pages.dev/docs/next/getting-started

CryptoDuels hoy silencia ese aviso y salta Serwist entero en Vercel. Son parches deliberados y documentados; no los copies fuera de este repo:

| Workaround en el repo | Por qué | Consecuencia asumida |
|---|---|---|
| `SERWIST_SUPPRESS_TURBOPACK_WARNING = '1'` | modo clásico + Turbopack emite el warning | el timing del SW no es el que describen los docs |
| `if (!process.env.VERCEL)` alrededor de `withSerwist` | `brace-expansion` (CJS) rompe el bundler ESM de Next 16 en Vercel | **no hay SW en Vercel**: la PWA hoy solo existe en dev/self-host |
| `disable: NODE_ENV === 'development'` | SW viejo sirviendo chunks de dev | dev nunca ejercita el SW |

Regla: cualquier capacidad nueva de PWA (push, precache de rutas, fallback) va por configurator mode. Añadir otro `SUPPRESS_*` empeora el problema, no lo resuelve.

### 4.2 Configurator mode (target)

Configurator mode es la integración recomendada desde Serwist 9.4: saca el build del ciclo de webpack, corre **después** de que Next haya prerenderizado (precache exacto de rutas SSG) y es agnóstico de bundler — *"it works with Turbopack as well, eliminating the need for a separate implementation like `@serwist/turbopack`"*. Fuente: https://serwist.pages.dev/docs/next/config

`@serwist/turbopack` existe (9.6.0, paquete independiente con `createSerwistRoute()` para un route handler `app/serwist/[path]/route.ts`) pero no hace falta en configurator mode; no añadirlo. Fuente: https://serwist.pages.dev/docs/next/turbo

Comandos (`pnpm add -D`, sin `npx`), `serwist.config.js`, `next.config.mjs` sin wrapper, scripts `serwist build --watch`, prereqs, `public/sw*` en gitignore y la decisión de tipos: `references/configurator-mode.md`.

### SW template (with type declarations)

El template completo (`__SW_MANIFEST`, `Serwist`, `fallbacks`) está en `references/service-worker-templates.md`.

La ruta del fallback tiene que coincidir **exactamente** en los tres sitios: el `url` de `additionalPrecacheEntries`, el `url` de `fallbacks` y el directorio real (`apps/web/app/~offline/page.tsx`). Si uno cambia, la navegación offline devuelve un 404 cacheado en vez de la página.

### SerwistProvider (official registration)

Register the SW with `SerwistProvider`. En CryptoDuels **no** va en `app/layout.tsx`: ese archivo es deliberadamente server-only (un client component ahí mete el runtime de React en `/privacy`, `/terms`, `/accesibilidad` y `/~offline`, coste medido y documentado en el propio archivo). El provider vive en `apps/web/src/shared/providers/ServiceWorkerProvider.tsx` y se monta desde `app/(interactive)/layout.tsx`, con `disable` en Vercel y dev.

Componente completo, qué auto-gestiona `SerwistProvider` (incluido `updateViaCache: "none"`) y CTA de actualización + install prompt: `references/service-worker-templates.md`.

## 5. Viewport & Touch

```ts
// apps/web/app/layout.tsx
import type { Viewport } from 'next'

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  // themeColor acaba en un <meta> del HTML, donde `var(--background)` no resuelve:
  // sale de la constante TS que espeja el token.
  themeColor: BRAND_DARK,
}
```

**No pongas `maximumScale: 1` ni `userScalable: false`.** Bloquear el zoom no protege de nada y rompe accesibilidad: MDN advierte que `user-scalable: no` impide a personas con baja visión leer el contenido, que WCAG exige 2× de escalado mínimo (recomendado 5×) y que `maximum-scale` lo ignoran por defecto iOS 10+ y la configuración del navegador. Fuente: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/meta/name/viewport. El repo omite ambos a propósito; `viewportFit: 'cover'` sí es necesario para `env(safe-area-inset-*)`.

```css
* { touch-action: manipulation; }
body { overscroll-behavior: none; }
.game-area { padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
```

> **svh/dvh**: `dvh` para contenedores de juego interactivos, `svh` para secciones estáticas (landing/hero). Siempre con fallback `vh`. Unidad y soporte: https://developer.mozilla.org/en-US/docs/Web/CSS/length. En este repo ya es invariante: `min-h-[100dvh]`, nunca `h-screen`.

## 6. Mobile Game UX

| Concern | Mobile |
|---------|--------|
| Tap targets | Grounded en 24×24 CSS px de mínimo (WCAG 2.2 SC 2.5.8, AA); en la práctica 44–48 px, que es lo que usan iOS HIG y Material. Fuente: https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html |
| Hover | Remove — use `:active` |
| Font size | Min 16px inputs (prevents iOS auto-zoom) |
| Orientation | Portrait via manifest |
| Result reveal | Large tap zone + `navigator.vibrate` |

## 7. React Native Roadmap

Move to RN when: push notifications (iOS < 16.4), native Ronin Wallet deep links, app store presence, camera/biometric auth.

**Ronin Waypoint → Ronin Stash (Privy)**: Waypoint está deprecado con fecha límite 2026-09-30, así que planificar una integración RN sobre el SDK de Waypoint es invertir en código muerto. Antes de comprometerse con un SDK móvil, confirma en la documentación de Ronin qué superficie publica Stash para React Native; el pin `@sky-mavis/waypoint-native v0.2.x` que aparecía aquí no tenía fuente y se ha retirado.

## 8. Gotchas

| Gotcha | Detail |
|--------|--------|
| Turbopack + `withSerwist` | Modo clásico no soporta Turbopack y Next 16 lo usa en dev y build. El repo silencia el warning; no añadas supresiones nuevas. Ver §4.1 |
| SW ausente en Vercel | `withSerwist` se salta en Vercel (`brace-expansion` CJS). Ninguna feature de PWA puede considerarse entregada hasta migrar a configurator mode |
| Ruta del fallback | `/~offline` en `additionalPrecacheEntries`, en `fallbacks` y en `app/~offline/page.tsx`. Con `~`, y los tres iguales |
| iOS push | Only for home screen installs on iOS 16.4+ |
| Ronin Waypoint → Ronin Stash (Privy) | Waypoint deprecated; Ronin Stash by Sep 30 2026. tanto-widget v0.0.5+ bundles Ronin Stash support. |
| SW path | `public/sw.js` (generado por Serwist) controla todo lo que cae bajo su scope |
| SW como superficie de ataque | El SW sirve HTML y JS a todos los usuarios: nunca cachees respuestas autenticadas ni APIs con datos de jugador, y mantén el scope en `/` sin comodines. Un SW sigue activo con la pestaña cerrada y hasta que se desregistra o se reemplaza (lifecycle: https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API) |
| Manifest caching | Browsers cache aggressively — test in incognito |
| `standalone` | Hides URL bar — implement in-app navigation |
| iOS LRU eviction | Safari evicts storage under pressure. Never trust SW cache as game state source. |
| `Cache-Control: no-store` | Blocks SW caching — audit when offline breaks |
| `updateViaCache: "none"` | Default on SerwistProvider registration (correct) |
| Lighthouse PWA audit | Deprecated — use DevTools Application → Installability tab |
| Dev mode SW | `disable` prop de `SerwistProvider` — nunca registrar el SW a mano en dev |
| Precache de rutas prerenderizadas | Automático en configurator mode; desactivable con `precachePrerendered: false`. En modo clásico no existe |

## 9. Push Notifications

**Estado en el repo (2026-11-16)**: no hay implementación todavía — cero `PushManager`, cero handler VAPID en `apps/web`. Todo lo de esta sección es la guía de implementación, no una descripción del código. Y solo tendrá efecto cuando el SW exista también en producción (§4.1).

**Permission timing (CRITICAL)**: `denied` is IRREVERSIBLE. NEVER request on page load.

| Moment | Action |
|--------|--------|
| Page load | Do NOT request |
| First queue entry | Contextual prompt → `Notification.requestPermission()` |
| Already granted | Skip prompt |
| Already denied | In-app banner explaining how to re-enable |

`showNotification` + `notificationclick`, subscription con `PushManager` (VAPID), handler server-side, generación del par VAPID y tabla de soporte por plataforma (iOS Safari solo en PWA instalada 16.4+): `references/push-notifications.md`.

## 10. Anti-Patterns

| Anti-Pattern | Correct |
|--------------|---------|
| Using `next-pwa` | Use `@serwist/next` |
| Copying the classic `withSerwist` wrapper into new work | Configurator mode (§4.2) — el modo clásico es webpack-only y Next 16 corre Turbopack |
| Añadir `SERWIST_SUPPRESS_TURBOPACK_WARNING` / saltarse Serwist en un entorno más | Arreglar el modo, no el warning |
| Adoptar `@serwist/turbopack` | Configurator mode lo hace innecesario |
| `installSerwist()` | `new Serwist().addEventListeners()` |
| `maximumScale`/`userScalable: false` | Dejar el zoom libre (WCAG) — §5 |
| `h-screen` en contenedores de juego | `min-h-[100dvh]` |
| No offline fallback | Ruta `/~offline` + entrada en `fallbacks` |
| SW en desarrollo | `disable` prop de `SerwistProvider` |
| Trusting SW cache as game state | Always re-validate against chain/worker |
| Manual SW registration | `SerwistProvider` desde `@serwist/next/react` |
| Hex literals en manifest/themeColor | Constantes de `app/_constants/branding.ts` |

---

**Verificado 2026-11-30.** Serwist: `@serwist/next` latest 9.6.0 (https://registry.npmjs.org/-/package/@serwist/next/dist-tags), changelog 9.5.14/9.5.15/9.6.0 (https://github.com/serwist/serwist/blob/main/packages/next/CHANGELOG.md), migración a tsdown en 9.5.9 (mismo changelog), preview 10.0.0-preview.14 con `./react` y `./config` eliminados (https://registry.npmjs.org/@serwist/next/10.0.0-preview.14), Serwist 10 «seriously prolonged» y peer Next ≥ 15.0.0 (https://github.com/serwist/serwist/issues/54 y https://serwist.pages.dev/docs/next/turbo), 0 security advisories en el repo (https://github.com/serwist/serwist/security/advisories). Configurator mode y `~offline` (https://serwist.pages.dev/docs/next/config), límite Turbopack del modo clásico (https://serwist.pages.dev/docs/next/getting-started y https://github.com/serwist/serwist/blob/main/packages/next/src/index.ts). CVE-2023-54404 rechazado por NVD (https://nvd.nist.gov/vuln/detail/CVE-2023-54404). Viewport y zoom (https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/meta/name/viewport), target size 24×24 (https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html). Estado del repo: `apps/web/next.config.mjs`, `apps/web/src/sw.ts`, `apps/web/src/shared/providers/ServiceWorkerProvider.tsx`, `apps/web/app/manifest.ts`, `apps/web/app/~offline/page.tsx`, `pnpm-lock.yaml`.

Retirado de esta skill por falta de fuente primaria: iOS 26 «todo sitio se abre como web app», Declarative Web Push en Safari 18.4, porcentaje de cobertura de `dvh`, criterios de instalabilidad 2026, SDK RN de Waypoint con versión. Si vuelven, con enlace al release oficial.
