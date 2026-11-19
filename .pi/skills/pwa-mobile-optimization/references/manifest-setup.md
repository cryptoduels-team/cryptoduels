# Manifest Setup & PWA Metadata — material de referencia

> Extraído de SKILL.md (reducción a <5,000 tokens). El procedimiento y las reglas
> duras siguen en SKILL.md §2–§3; aquí van los snippets completos y las tablas.

## Richer install dialog (Android)

Add `description` + `screenshots[]` to the manifest for an app-store-style install dialog.

```ts
// app/manifest.ts
screenshots: [
  { src: '/screenshots/lobby.png', sizes: '1080x1920', type: 'image/png', form_factor: 'narrow' },
  { src: '/screenshots/duel.png', sizes: '1080x1920', type: 'image/png', form_factor: 'narrow' },
],
```

## PWA metadata

Add `applicationName`, `appleWebApp`, `openGraph`, `twitter` metadata for full PWA polish. In this repo `app/layout.tsx` already does `export const metadata = rootMetadata`, sourced from `apps/web/src/shared/lib/site-metadata.ts` — extend that file, not the layout, and keep `layout.tsx` free of client components (see SKILL.md §4). Next.js automatically injects appropriate meta tags:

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

## app/manifest.ts

```ts
// app/manifest.ts — colores desde _constants/branding.ts, nunca hex literals
import type { MetadataRoute } from 'next'
import { BRAND_DARK } from './_constants/branding'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'CryptoDuels — Duelos P2P en Ronin',
    short_name: 'CryptoDuels',
    description: 'Duelos 1v1 P2P con USDC en Ronin. Resultados verificados on-chain por VRF.',
    start_url: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: BRAND_DARK,
    theme_color: BRAND_DARK,
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    categories: ['games', 'entertainment'],
  }
}
```

No `<link rel="manifest">` needed — Next.js injects it. Convención: https://nextjs.org/docs/app/api-reference/file-conventions/metadata/manifest

## Estado real del repo (2026-11-16)

La ruta todavía no cumple lo de arriba:

| Pieza | Hoy | Falta |
|---|---|---|
| `app/manifest.ts` | `display: 'standalone'`, `start_url: '/'`, colores desde `BRAND_DARK` | `icons: []`, sin `orientation` ni `categories` |
| `app/icon.tsx` / `app/apple-icon.tsx` | generados con `next/og`, 32×32 y 180×180 | falta el par 192 y 512 (maskable) que Chrome exige |
| `public/manifest.json` | fichero estático duplicado con `start_url: '/lobby'` | la ruta `app/manifest.ts` gana; borrar el estático en vez de editarlo |

No añadas hex al manifest para «arreglar» el tema: `theme_color` y `background_color` se emiten como `<meta>`/JSON y no resuelven `var(--background)`, por eso viven como constantes TS espejo de los tokens (mismo patrón que `app/layout.tsx`).

## Manifest Hints (browser optimization)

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
