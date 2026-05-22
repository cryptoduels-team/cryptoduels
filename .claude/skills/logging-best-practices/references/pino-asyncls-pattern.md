# Pino + AsyncLocalStorage — Patrón de migración futura

Este patrón aplica si el worker custom logger crece en complejidad y se migra a
Pino. El worker actual (`apps/worker/src/logger.ts`) usa `emit` custom — no Pino.

## Cuándo migrar a Pino

Considerar si el worker necesita:
- Transports en worker thread (pino.transport) — para envío async sin bloquear el event loop
- Redact automático con paths (actualmente manual en logger custom)
- Child loggers con contexto heredado
- Pretty-print en desarrollo sin modificar el código

Pino **10.3.x** (latest 2026): Node.js 20+ requerido (Node 18 dropped en v10.0).

## Implementación con Proxy

```typescript
import pino from 'pino';
import { AsyncLocalStorage } from 'node:async_hooks';

type WsLogContext = { connectionId: string; playerId?: string; traceId?: string };
export const wsLogContext = new AsyncLocalStorage<WsLogContext>();

const baseLogger = pino({
  level: process.env.LOG_LEVEL ?? 'info',
  base: {
    service: 'cryptoduels-worker',
    version: process.env.GIT_SHA,
    region: process.env.RAILWAY_REGION,
    environment: process.env.NODE_ENV,
  },
  redact: {
    paths: ['*.privateKey', '*.signature', '*.password', '*.rawMessage'],
    censor: '[REDACTED]',
  },
});

export const logger = new Proxy(baseLogger, {
  get(target, prop) {
    const ctx = wsLogContext.getStore();
    if (ctx && typeof (target as Record<string | symbol, unknown>)[prop] === 'function') {
      const child = target.child(ctx);
      return (child as Record<string | symbol, unknown>)[prop].bind(child);
    }
    return (target as Record<string | symbol, unknown>)[prop];
  },
});
```

## Ventajas vs. parameter-drilling

- Cero threading de `connectionId`/`playerId` por la cadena async
- Sobrevive `await`, callbacks, background jobs
- Error handlers reciben contexto sin parámetros extra

## AsyncLocalStorage overhead

`AsyncLocalStorage` overhead <2% en Node.js 22+ (V8 async context slot, O(1) lookup).
