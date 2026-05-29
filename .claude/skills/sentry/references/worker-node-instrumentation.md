# Sentry Node.js — apps/worker (CryptoDuels)

> Reference para `apps/worker` (Node 24). Cubre setup en worker no-Next.js, AsyncLocalStorage,
> WebSocket trace propagation, Ronin RPC instrumentation, y graceful shutdown. Cargar al
> instrumentar el worker — no leer en setup de frontend.

## Setup en `apps/worker`

El worker NO es Next.js — usa `@sentry/node` v10.55.0 (no `@sentry/nextjs`). Node 24 soportado con binarios prebuilt. El init MUST ir en un archivo preload que se importa antes que cualquier otro modulo (incluido viem, ws, ioredis):

```typescript
// apps/worker/src/instrument.ts — FIRST IMPORT
import * as Sentry from '@sentry/node'

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.NODE_ENV,
  tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
  enableLogs: true,

  // Auto-instrumentation: HTTP, ioredis, ws (built-in)
  // No incluir openTelemetry custom — Sentry v10 vendoriza AsyncLocalStorageContextManager
  integrations: [
    Sentry.consoleLoggingIntegration({ levels: ['warn', 'error'] }),
  ],

  // Strip wallet addresses de breadcrumbs antes de enviar
  beforeBreadcrumb(crumb) {
    if (crumb.message?.match(/0x[a-fA-F0-9]{40}/)) {
      crumb.message = crumb.message.replace(/0x[a-fA-F0-9]{40}/g, '0x***')
    }
    return crumb
  },
})
```

```typescript
// apps/worker/src/index.ts
import './instrument'  // PRIMERA línea — antes de cualquier otra importación
import { startServer } from './server'
import { startMatchmaking } from './matchmaking'
// ...
```

**Por qué primero**: Sentry parchea módulos via `require-in-the-middle` durante el init. Si
importas `viem` o `ws` antes, el auto-instrumentation no los engancha.

## AsyncLocalStorage — context isolation

Sentry v10 usa `AsyncLocalStorage` de Node (vía `AsyncLocalStorageContextManager` vendorizado
de OpenTelemetry) para mantener scope/trace por request. Esto significa:

- Cada conexión WS → su propio isolation scope automáticamente
- `Sentry.setUser()` dentro de un handler WS NO contamina otras conexiones
- `Sentry.startSpan()` propaga `trace_id` a operaciones async hijas (RPC, Redis, etc.)

NO necesitas wrappear manualmente con `runInAsyncScope` o `AsyncLocalStorage.run()` — Sentry
lo hace en el handler del adapter (HTTP, ws). Para handlers custom (matchmaking tick, cron
interno) sí: usa `Sentry.withIsolationScope(() => ...)`.

```typescript
// matchmaking tick — aislar scope por iteración
setInterval(() => {
  Sentry.withIsolationScope(async (scope) => {
    scope.setTag('component', 'matchmaking-tick')
    await processQueue()
  })
}, 1000)
```

## WebSocket trace propagation

El worker recibe mensajes WS desde el frontend. Para enlazar el trace browser → worker:

### Frontend (apps/web)

```typescript
// hooks/useWebSocket.ts — al enviar mensaje, inyectar headers Sentry
import * as Sentry from '@sentry/nextjs'

function sendWithTrace(ws: WebSocket, type: string, payload: unknown) {
  const span = Sentry.getActiveSpan()
  const traceHeader = span ? Sentry.spanToTraceHeader(span) : null
  const baggage = Sentry.getDynamicSamplingContextFromSpan(span)

  ws.send(JSON.stringify({
    type, payload,
    sentryTrace: traceHeader,
    baggage: baggage ? Sentry.dynamicSamplingContextToSentryBaggageHeader(baggage) : null,
  }))
}
```

### Worker (apps/worker)

```typescript
// ws-protocol/handler.ts — al recibir, continuar el trace
import * as Sentry from '@sentry/node'

ws.on('message', (raw) => {
  const msg = JSON.parse(raw.toString())

  Sentry.continueTrace(
    { sentryTrace: msg.sentryTrace, baggage: msg.baggage },
    () => Sentry.startSpan(
      { op: 'ws.message', name: `ws ${msg.type}` },
      async (span) => {
        span.setAttribute('ws.message_type', msg.type)
        await dispatchHandler(msg, ws)
      },
    ),
  )
})
```

Resultado: en Sentry verás el trace completo `frontend → ws message → matchmaking → operator
tx → DuelResolved` en una sola vista.

## Ronin RPC instrumentation (viem)

viem no tiene auto-instrumentation Sentry oficial. Wrappear lecturas/escrituras criticas:

```typescript
// apps/worker/src/services/operator.ts
import * as Sentry from '@sentry/node'

async function sendOperatorTx(args: { player1: Address; player2: Address; gameType: number }) {
  return Sentry.startSpan(
    {
      op: 'rpc.call',
      name: 'operator.createDuel',
      attributes: {
        'rpc.system': 'ronin',
        'rpc.chain_id': process.env.CHAIN_ID,
      },
    },
    async (span) => {
      const hash = await walletClient.writeContract({
        address: contracts.duelManager,
        abi: duelManagerAbi,
        functionName: 'createDuel',
        args: [args.player1, args.player2, args.gameType],
      })
      span.setAttribute('rpc.tx_hash', hash)

      const receipt = await publicClient.waitForTransactionReceipt({ hash })
      span.setAttribute('rpc.gas_used', String(receipt.gasUsed))
      span.setAttribute('rpc.block_number', String(receipt.blockNumber))
      return { hash, receipt }
    },
  )
}
```

## Crons en worker (no Vercel)

Para crons que corren en worker (no Vercel Cron), usar `withMonitor` directamente. **Importante**:
crear cliente RPC + autenticar ANTES de `withMonitor` — Sentry marca el check-in como `in_progress`
inmediatamente al entrar al callback, así que setup lento dentro causa falsos positivos.

```typescript
// apps/worker/src/jobs/state-recovery.ts
async function runStateRecovery() {
  // Setup ANTES de withMonitor
  await connectRedis()
  const lastBlock = await getCheckpoint()

  return Sentry.withMonitor(
    'duel-state-recovery',
    async () => {
      const newBlock = await replayEventsFrom(lastBlock)
      await saveCheckpoint(newBlock)
    },
    {
      schedule: { type: 'crontab', value: '*/5 * * * *' },
      checkinMargin: 2,
      maxRuntime: 4,
      timezone: 'UTC',
    },
  )
}
```

## Graceful shutdown (drain Sentry buffer)

Antes de matar el proceso, flush eventos pendientes:

```typescript
// apps/worker/src/lifecycle.ts
async function gracefulShutdown(signal: string) {
  console.log(`Received ${signal}, draining...`)
  drainingActive = true

  // 30s para que clientes WS terminen
  await new Promise((r) => setTimeout(r, drainingSeconds * 1000))

  // Flush Sentry: 5s timeout para enviar eventos pendientes
  await Sentry.close(5000)

  process.exit(0)
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'))
process.on('SIGINT', () => gracefulShutdown('SIGINT'))
```

`Sentry.close(timeout)` flusha el transport buffer y cierra el SDK. Si no llamas, los ultimos
errores antes del shutdown se pierden.

## Anti-patterns Worker

| MAL | BIEN |
|-----|------|
| `import './instrument'` despues de otros imports | PRIMERA línea de `index.ts` |
| `@sentry/nextjs` en worker | `@sentry/node` (worker no es Next.js) |
| Wrappear cada operación viem en span | Solo escrituras + lecturas largas (`waitForTransactionReceipt`) |
| Setup pesado dentro de `withMonitor` callback | Setup ANTES, callback solo ejecuta el job |
| `process.exit(0)` sin `Sentry.close()` | `await Sentry.close(5000)` antes de exit |
| `Sentry.setUser()` global en worker | Por isolation scope (cada conexión WS o tick) |
