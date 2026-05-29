# AsyncLocalStorage + React 19 root callbacks

Detalle completo de correlation context en el worker y de los callbacks de error de React 19.

## AsyncLocalStorage para correlation context

Worker Node.js: `AsyncLocalStorage` (ALS) propaga `requestId`, `playerId`, `duelId` por toda la cadena async sin pasarlos por argumento. Un error capturado N capas abajo conserva el contexto del request original.

```typescript
import { AsyncLocalStorage } from 'node:async_hooks'

interface RequestCtx { requestId: string; playerId?: Address; duelId?: bigint }
export const requestCtx = new AsyncLocalStorage<RequestCtx>()

// Wrap WS message handler
ws.on('message', (raw) => {
    const requestId = crypto.randomUUID()
    requestCtx.run({ requestId }, async () => {
        try {
            await handleMessage(raw)
        } catch (err) {
            const ctx = requestCtx.getStore()
            logger.error('ws_handler_failed', {
                ...ctx, // requestId, playerId, duelId — automaticamente
                err: { name: (err as Error).name, message: (err as Error).message },
            })
        }
    })
})

// En cualquier capa profunda:
function enrichLog(level: string, msg: string, extra: Record<string, unknown>) {
    const ctx = requestCtx.getStore() ?? {}
    return { level, msg, ...ctx, ...extra }
}
```

**Notas Node 2026**:

- **CVE-2025-59466** (parchado 13 enero 2026): crash crítico en Node 20/22 por stack overflow en `async_hooks` — el proceso salía con código 7 antes de que `try/catch` pudiera interceptarlo. Afectaba prácticamente toda app con ALS activo. Parches: Node 20.20.0, 22.22.0, 24.13.0. **Versiones anteriores a esas no son seguras.**
- Node 24+: ALS reimplementado con `AsyncContextFrame` (V8 nativo) — más rápido, sin la vulnerabilidad anterior, y sin depender de `async_hooks` internamente. Si migran a Node 24, no requiere cambios de código de aplicación.
- APM tools que usen `async_hooks.createHook()` directamente (Datadog, New Relic) siguen siendo vulnerables al crash en Node 20/22 no parcheado — verificar versión de agente.
- NO usar ALS para state caching ni session storage — solo correlation context, request-scoped flags, y enriquecer logs/errores.

## React 19 — Root error callbacks

`createRoot`/`hydrateRoot` aceptan tres callbacks que React invoca antes de loggear a consola. CryptoDuels los usa para reportar a Sentry.

```typescript
// app/providers.tsx (cliente)
import { createRoot } from 'react-dom/client'
import * as Sentry from '@sentry/nextjs'

createRoot(container, {
    // Caught por un Error Boundary (incluye ErrorBoundary de Next.js)
    onCaughtError: (error, errorInfo) => {
        Sentry.captureException(error, {
            extra: { componentStack: errorInfo.componentStack, source: 'caught' },
        })
    },
    // NO atrapado por ningun boundary — antes de React 19 iba a console.error solamente
    onUncaughtError: (error, errorInfo) => {
        Sentry.captureException(error, {
            level: 'fatal',
            extra: { componentStack: errorInfo.componentStack, source: 'uncaught' },
        })
    },
    // React auto-recupera (concurrent rendering retry exitoso)
    onRecoverableError: (error, errorInfo) => {
        Sentry.captureMessage('react_recovered', {
            level: 'warning',
            extra: { error: String(error), componentStack: errorInfo.componentStack },
        })
    },
})
```

**Cambios de comportamiento en React 19**:

- Errores NO atrapados por Error Boundary: ahora reportan a `window.reportError` (antes solo `console.error`).
- Errores atrapados: van a `console.error` (sin doble log).
- Definir `onUncaughtError`/`onCaughtError` **override** los defaults — perdes el log dev-mode automatico. Si lo necesitas, llamar `console.error` manualmente dentro del callback.
- En Next.js 16 App Router, `error.tsx` y `global-error.tsx` siguen siendo Error Boundaries — los root callbacks complementan, no reemplazan. Sentry recomienda ambos: boundaries para fallback UI con contexto, root callbacks como red de seguridad global.

**Combinacion con `error.tsx`** (Next.js 16):

```typescript
// app/error.tsx
'use client'
import * as Sentry from '@sentry/nextjs'
import { useEffect } from 'react'

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
    useEffect(() => {
        try {
            Sentry.captureException(error, { tags: { digest: error.digest } })
        } catch (sentryError) {
            // Fallback log — Sentry caido o ad-blocker. Vercel log drains lo capturan.
            console.error('sentry_failed', sentryError, 'original:', error)
        }
    }, [error])

    return <button onClick={reset}>Reintentar</button>
}
```

## Next.js 16.2: unstable_retry()

`unstable_retry()` combina `router.refresh()` + `reset()` dentro de un `startTransition`. Preferable a `reset()` cuando el error viene del RSC/data fetching phase, no solo del render.

- `reset()`: limpia el estado del boundary y re-renderiza los children — solo útil para errores de render transitorios.
- `unstable_retry()`: re-fetches datos + re-renderiza — útil cuando el problema viene de una query o Server Component.

```typescript
// app/error.tsx — Next.js 16.2+
'use client'
import * as Sentry from '@sentry/nextjs'
import { useEffect } from 'react'

export default function Error({
    error,
    unstable_retry,
}: {
    error: Error & { digest?: string }
    unstable_retry: () => void
}) {
    useEffect(() => {
        try {
            Sentry.captureException(error, { tags: { digest: error.digest } })
        } catch (sentryError) {
            console.error('sentry_failed', sentryError, 'original:', error)
        }
    }, [error])

    return (
        <div>
            <p>Algo salió mal.</p>
            <button onClick={() => unstable_retry()}>Reintentar</button>
        </div>
    )
}
```

**Nota**: la firma `{ error, unstable_retry }` es inline para evitar depender del tipo `ErrorInfo` de `'next/error'` que puede cambiar entre minor versions.

## `using` / `await using` — Explicit Resource Management (TS 5.2+, Node 20+)

Limpieza determinista de recursos. Relevante para CryptoDuels en: locks de jugador (mutex), clientes Redis, streams de eventos on-chain.

### Ejemplo: mutex lock con `using`

```typescript
// Implementar Symbol.dispose en el lock
class PlayerLock implements Disposable {
    constructor(private readonly playerId: string) {}

    [Symbol.dispose]() {
        releaseLock(this.playerId) // cleanup garantizado al salir del scope
    }
}

async function processAction(playerId: string) {
    using lock = acquirePlayerLock(playerId) // lock liberado al salir, incluso si hay error
    await executeAction(playerId)
    // lock.[Symbol.dispose]() llamado aquí automáticamente
}
```

### `DisposableStack` para múltiples recursos

```typescript
async function withResources() {
    using stack = new DisposableStack()
    const conn = stack.use(openDbConnection())     // dispose en LIFO
    const client = stack.use(openRedisClient())
    stack.defer(() => logger.info('cleanup complete'))
    await doWork(conn, client)
    // cleanup: logger → redis → db (LIFO)
}
```

### `SuppressedError` — captura ambos errores

Cuando el cuerpo lanza Y el `dispose` también lanza, el error original queda en `error.suppressed`:

```typescript
try {
    using resource = getResource()
    throw new Error('body error')
    // resource[Symbol.dispose]() lanza 'dispose error'
} catch (err) {
    if (err instanceof SuppressedError) {
        // err.error = 'dispose error' (el que llegó último)
        // err.suppressed = 'body error' (el original, preservado)
        logger.error('resource_cleanup_conflict', {
            disposeError: err.error,
            originalError: err.suppressed,
        })
    }
}
```

**Diferencia clave con `finally`**: `finally` traga el error original si lanza. `SuppressedError` preserva ambos — el original no desaparece silenciosamente.

**Notas de compatibilidad**:
- `Symbol.dispose` / `Symbol.asyncDispose`: Node 20+ nativo. Node < 20: polyfill `disposablestack`.
- `await using`: edge cases pendientes en TS 5.8/6.0 — preferir `using` sync mientras no sea estrictamente necesario lo async.
- `DisposableStack` y `AsyncDisposableStack`: disponibles en Node 22+ nativo; TS 5.2+ en tipos.

