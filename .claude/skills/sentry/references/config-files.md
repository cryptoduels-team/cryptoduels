# Sentry Configuration Files — Next.js 16

Full content of all 5 Sentry config files. Load when setting up Sentry from scratch or debugging config.

## instrumentation-client.ts (antes sentry.client.config.ts)

Desde SDK 9.9.0+ y Next.js 15.3+, el wizard genera `instrumentation-client.ts` en lugar de `sentry.client.config.ts`. Ambos funcionan, pero `instrumentation-client.ts` es requerido para Turbopack.

```typescript
import * as Sentry from '@sentry/nextjs'

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.NODE_ENV,

  // Performance: 10% en prod, 100% en dev
  tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,

  // Structured logging
  enableLogs: true,

  // PII stripping en logs antes de enviar (GDPR)
  beforeSendLog: (log) => {
    return log
  },

  // Session Replay — GDPR compliant
  integrations: [
    Sentry.replayIntegration({
      maskAllText: true,       // OBLIGATORIO: ocultar texto (DNI, IBAN, email)
      maskAllInputs: true,     // OBLIGATORIO: ocultar inputs (forms con DNI, IBAN)
      blockAllMedia: true,     // OBLIGATORIO: no grabar media
    }),
  ],
  replaysSessionSampleRate: 0,    // No grabar sesiones normales
  replaysOnErrorSampleRate: 1.0,  // Grabar 100% de sesiones con error

  // Filtrar errores ruidosos
  ignoreErrors: [
    'ResizeObserver loop',
    'Non-Error promise rejection',
    /Loading chunk \d+ failed/,
    'AbortError',
    'ChunkLoadError',
  ],
})
```

## sentry.server.config.ts

```typescript
import * as Sentry from '@sentry/nextjs'

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.NODE_ENV,
  tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
  enableLogs: true,
})
```

## sentry.edge.config.ts

```typescript
import * as Sentry from '@sentry/nextjs'

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.NODE_ENV,
  tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
})
```

## instrumentation.ts

```typescript
import * as Sentry from '@sentry/nextjs'

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./sentry.server.config')
  }
  if (process.env.NEXT_RUNTIME === 'edge') {
    await import('./sentry.edge.config')
  }
}

// Captura errores de Server Components, proxy, API routes
export const onRequestError = Sentry.captureRequestError
```

## next.config.ts (withSentryConfig)

```typescript
import { withSentryConfig } from '@sentry/nextjs'

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,

  // Solo logear uploads en CI
  silent: !process.env.CI,

  // Source maps de mas archivos (stack traces legibles)
  widenClientFileUpload: true,

  // Eliminar source maps del bundle despues de upload (10.44+)
  sourcemaps: {
    filesToDeleteAfterUpload: ['.next/static/**/*.map'],
  },

  // Evita ad-blockers ruteando via tu servidor
  tunnelRoute: '/monitoring',

  // Cron monitors automaticos para vercel.json crons
  automaticVercelMonitors: true,

  // Tree-shaking: eliminar logger debug en produccion
  webpack: {
    treeshake: {
      removeDebugLogging: true,
    },
  },

  // Tree-shaking (Webpack ONLY — no-op con Turbopack, GitHub issue #18758)
  webpack: {
    treeshake: {
      removeDebugLogging: true,
    },
  },

  // Turbopack (Next.js 16 default bundler) — experimental
  _experimental: {
    turbopackApplicationKey: 'cryptoduels',
    turbopackReactComponentAnnotation: {
      enabled: true,
      // Excluir componentes con wallet address / firma (PII)
      ignoredComponents: ['WalletConnectButton', 'SiweSignature'],
    },
    vercelCronMonitoring: true,
  },
})
```

## Variables de Entorno

```env
# .env.local (NUNCA commitear)
NEXT_PUBLIC_SENTRY_DSN=https://xxx@o123.ingest.sentry.io/456
SENTRY_DSN=https://xxx@o123.ingest.sentry.io/456
SENTRY_ORG=cryptoduels
SENTRY_PROJECT=cryptoduels-web
SENTRY_AUTH_TOKEN=sntrys_xxx
```

**Importante**: `NEXT_PUBLIC_SENTRY_DSN` (client-side) y `SENTRY_DSN` (server-side) pueden ser el mismo valor. El DSN NO es un secreto. El `SENTRY_AUTH_TOKEN` SI es secreto.

## Error Boundary (App Router)

```tsx
// src/app/error.tsx
'use client'

import { useEffect } from 'react'
import * as Sentry from '@sentry/nextjs'

export default function Error({ error, reset }: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    Sentry.captureException(error)
  }, [error])

  return (
    <div>
      <h2>Algo salio mal</h2>
      <button onClick={reset}>Reintentar</button>
    </div>
  )
}
```

## withServerActionInstrumentation

```typescript
"use server"
import * as Sentry from '@sentry/nextjs'
import { headers } from 'next/headers'

export async function createDuel(formData: FormData) {
  return Sentry.withServerActionInstrumentation(
    'createDuel',
    {
      headers: await headers(),
      formData,
      recordResponse: true,
    },
    async () => {
      const result = await processDuel(formData)
      return { success: true, data: result }
    }
  )
}
```

## wrapApiHandlerWithSentry

```typescript
export const GET = Sentry.wrapApiHandlerWithSentry(
  async (request) => Response.json({ status: 'ok' }),
  '/api/health'
)
```

## React 19 — `reactErrorHandler` + Custom Boundary

### Root-level hooks (`createRoot`)

Solo necesario si tienes islas de hidratación custom fuera del árbol Next.js. App Router no requiere esto — usa `src/app/error.tsx`.

```tsx
import { createRoot } from 'react-dom/client'
import * as Sentry from '@sentry/nextjs'

const root = createRoot(container, {
  onUncaughtError: Sentry.reactErrorHandler((error, errorInfo) => {
    console.warn('Uncaught error', error, errorInfo.componentStack)
  }),
  // onCaughtError puede duplicar — preferir solo uncaught
  onRecoverableError: Sentry.reactErrorHandler(),
})
```

**Advertencia**: en dev, React duplica los callbacks al handler global. Verificar siempre con build de producción.

### Custom Boundary con `captureReactException` (SDK ≥ 9.8.0)

Para aislar `<DuelArena>` sin crash de toda la app:

```tsx
import * as Sentry from '@sentry/nextjs'

class DuelArenaBoundary extends React.Component {
  state = { hasError: false }
  static getDerivedStateFromError() { return { hasError: true } }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    Sentry.captureReactException(error, info, {
      tags: { module: 'games', boundary: 'duel-arena' },
    })
  }
  render() {
    if (this.state.hasError) return <DuelFallback />
    return this.props.children
  }
}
```
