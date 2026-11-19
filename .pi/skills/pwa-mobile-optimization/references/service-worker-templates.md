# Service worker templates — material de referencia

> Extraído de SKILL.md §4.x. Las reglas que no se negocian (modo clásico = webpack-only,
> SW ausente en Vercel, `/~offline` coincidente en los tres sitios, provider fuera de
> `app/layout.tsx`) siguen en SKILL.md; aquí el código completo.

## SW template (with type declarations)

The service worker must include lib references and the global type declaration for `__SW_MANIFEST` to work correctly with TypeScript:

```ts
// src/sw.ts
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
      // `/~offline`, con tilde: es el nombre que usan los docs de Serwist.
      { url: "/~offline", matcher: ({ request }) => request.destination === "document" },
    ],
  },
});
serwist.addEventListeners();
```

La ruta del fallback tiene que coincidir **exactamente** en los tres sitios: el `url` de `additionalPrecacheEntries`, el `url` de `fallbacks` y el directorio real (`apps/web/app/~offline/page.tsx`). Si uno cambia, la navegación offline devuelve un 404 cacheado en vez de la página.

## SerwistProvider (official registration)

Register the SW with `SerwistProvider`. En CryptoDuels **no** va en `app/layout.tsx`: ese archivo es deliberadamente server-only (un client component ahí mete el runtime de React en `/privacy`, `/terms`, `/accesibilidad` y `/~offline`, coste medido y documentado en el propio archivo). El provider vive en `apps/web/src/shared/providers/ServiceWorkerProvider.tsx` y se monta desde `app/(interactive)/layout.tsx`:

```tsx
// apps/web/src/shared/providers/ServiceWorkerProvider.tsx — 'use client'
import { SerwistProvider } from '@serwist/next/react'

// SW desactivado en Vercel (sw.js no se genera allí) y en desarrollo.
const serwistDisabled =
  process.env.NEXT_PUBLIC_VERCEL_ENV !== undefined || process.env.NODE_ENV === 'development'

export function ServiceWorkerProvider() {
  return <SerwistProvider swUrl="/sw.js" disable={serwistDisabled} />
}
```

`SerwistProvider` auto-handles:

- SW registration with `updateViaCache: "none"` (recommended)
- `waiting` event → skip-waiting message
- Dev mode disable flag
- Unregister on unmount (SSR safety)

Source: [Serwist docs — Next.js getting started](https://serwist.pages.dev/docs/next/getting-started)

## Optional: custom update UX

If you want a custom toast instead of auto-reload, use Serwist's `SerwistProvider` with manual handling:

```tsx
// app/_components/sw-update-cta.tsx — 'use client'
import { useEffect, useState } from 'react'

let deferredPrompt: BeforeInstallPromptEvent | null = null

export function SWUpdateCTA() {
  const [updateAvailable, setUpdateAvailable] = useState(false)

  useEffect(() => {
    // Handlers guardados por referencia: `() => {}` en el cleanup no desregistra nada.
    const onControllerChange = () => setUpdateAvailable(true)
    const onInstallPrompt = (e: Event) => {
      e.preventDefault()
      deferredPrompt = e as unknown as BeforeInstallPromptEvent
    }

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange)
    window.addEventListener('beforeinstallprompt', onInstallPrompt)

    return () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange)
      window.removeEventListener('beforeinstallprompt', onInstallPrompt)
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
