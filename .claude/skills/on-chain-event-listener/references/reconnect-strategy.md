# Reconnect Strategy — viem WebSocket

## Por qué es necesario

viem's built-in `reconnect` option no funciona de forma confiable en varios escenarios:
- Issues #877, #2325, #2563 en wevm/viem
- `onclose` se dispara pero los watches no se reanudan
- Fallos silenciosos donde la conexión parece activa pero no recibe eventos

**Regla**: siempre implementar reconnect propio + watchdog de actividad.

## Implementación Completa

```ts
import { createPublicClient, webSocket, http } from 'viem'
import { backfillLogs } from './backfill'
import { loadCheckpoint, saveCheckpoint } from './checkpoint'
import { logger } from './logger'

const MAX_BACKOFF_MS = 30_000
const BASE_BACKOFF_MS = 1_000
const WATCHDOG_INTERVAL_MS = 10_000  // Post-L2: si no hay ningún bloque en 10s → WS muerta (pre-L2 era 60s)

interface EventListenerState {
  unwatch: (() => void) | null
  reconnectAttempts: number
  lastEventAt: number
  watchdogTimer: NodeJS.Timeout | null
  isShuttingDown: boolean
}

const state: EventListenerState = {
  unwatch: null,
  reconnectAttempts: 0,
  lastEventAt: Date.now(),
  watchdogTimer: null,
  isShuttingDown: false,
}

// Backoff exponencial con jitter
function getBackoffMs(attempt: number): number {
  const base = Math.min(BASE_BACKOFF_MS * Math.pow(2, attempt), MAX_BACKOFF_MS)
  const jitter = Math.random() * 0.2 * base  // ±20% jitter
  return Math.floor(base + jitter)
}

async function reconnect(
  wsUrl: string,
  vaultAddress: Address,
  handlers: EventHandlers,
): Promise<void> {
  if (state.isShuttingDown) return

  state.reconnectAttempts++
  const delay = getBackoffMs(state.reconnectAttempts)
  logger.warn({ attempt: state.reconnectAttempts, delay }, 'Reconnecting WebSocket...')

  await new Promise(resolve => setTimeout(resolve, delay))

  try {
    // Crear nuevo cliente WS (viem no expone socket directamente para reconectar)
    const newWsClient = createPublicClient({
      chain: roninChain,
      transport: webSocket(wsUrl, {
        keepAlive: { interval: 20_000 },
        retryCount: 0,  // Gestión manual de reconnect
      }),
    })

    // Backfill eventos perdidos durante la desconexión
    const lastBlock = await loadCheckpoint()
    const currentHead = await httpClient.getBlockNumber()

    if (lastBlock < currentHead) {
      logger.info({ lastBlock, currentHead }, 'Backfilling missed events after reconnect')
      await backfillLogs(httpClient, vaultAddress, VAULT_ABI, lastBlock + 1n, currentHead)
    }

    // Cancelar watch anterior si existe
    if (state.unwatch) {
      try { state.unwatch() } catch { /* ignore */ }
    }

    // Iniciar nueva suscripción
    state.unwatch = newWsClient.watchContractEvent({
      address: vaultAddress,
      abi: VAULT_ABI,
      onLogs: async (logs) => {
        state.lastEventAt = Date.now()
        state.reconnectAttempts = 0  // Reset en éxito
        for (const log of logs) await processLog(log, handlers)
      },
      onError: async (err) => {
        logger.error({ err }, 'watchContractEvent error — triggering reconnect')
        await reconnect(wsUrl, vaultAddress, handlers)
      },
    })

    state.lastEventAt = Date.now()
    logger.info('WebSocket reconnected successfully')

  } catch (err) {
    logger.error({ err }, 'Reconnect attempt failed')
    await reconnect(wsUrl, vaultAddress, handlers)  // Reintentar
  }
}

// Watchdog: detecta conexiones silenciosamente muertas
// Un nodo ocupado emite eventos frecuentemente. En Ronin (~3s/bloque) si hay actividad,
// deberías ver algo cada pocos minutos. Si no hay actividad legítima, usar watchBlocks.
function startWatchdog(wsUrl: string, vaultAddress: Address, handlers: EventHandlers): void {
  state.watchdogTimer = setInterval(async () => {
    const silenceMs = Date.now() - state.lastEventAt
    if (silenceMs > WATCHDOG_INTERVAL_MS) {
      // Verificar con un ping al nodo
      try {
        await httpClient.getBlockNumber()
        // Nodo OK pero sin eventos → verificar con watchBlocks si la WS sigue viva
        logger.debug({ silenceMs }, 'Watchdog: node alive, low activity')
      } catch (err) {
        logger.error({ err }, 'Watchdog: node unreachable — reconnecting')
        await reconnect(wsUrl, vaultAddress, handlers)
      }
    }
  }, WATCHDOG_INTERVAL_MS)
}

export async function startEventListener(
  wsUrl: string,
  vaultAddress: Address,
  handlers: EventHandlers,
): Promise<() => Promise<void>> {
  // Suscripción inicial
  state.unwatch = wsClient.watchContractEvent({
    address: vaultAddress,
    abi: VAULT_ABI,
    onLogs: async (logs) => {
      state.lastEventAt = Date.now()
      state.reconnectAttempts = 0
      for (const log of logs) await processLog(log, handlers)
    },
    onError: async (err) => {
      logger.error({ err }, 'Initial watchContractEvent error')
      await reconnect(wsUrl, vaultAddress, handlers)
    },
  })

  startWatchdog(wsUrl, vaultAddress, handlers)

  // Retorna función de shutdown
  return async () => {
    state.isShuttingDown = true
    if (state.watchdogTimer) clearInterval(state.watchdogTimer)
    if (state.unwatch) state.unwatch()
    await saveCheckpoint(await httpClient.getBlockNumber())
  }
}
```

## Alternativa: watchBlocks como heartbeat

Si el contrato tiene poca actividad (no siempre hay DuelCreated), usar `watchBlocks` como heartbeat de la conexión WS es más fiable que el watchdog de silencio de eventos:

```ts
// Post-L2: Ronin produce bloques cada ~2s (medido). Si no llega ninguno en 10s (~5 bloques) → WS muerta.
// (Pre-L2 era 30s threshold con bloques cada 3s)
let lastBlockAt = Date.now()
const unwatchBlocks = wsClient.watchBlocks({
  onBlock: () => { lastBlockAt = Date.now() },
  onError: () => reconnect(wsUrl, vaultAddress, handlers),
})

setInterval(() => {
  if (Date.now() - lastBlockAt > 10_000) {  // post-L2: 10s = 50-100 bloques perdidos
    logger.error('No blocks received in 10s — WS dead (post-L2 threshold)')
    reconnect(wsUrl, vaultAddress, handlers)
  }
}, 5_000)
```

Este enfoque es más robusto: Ronin produce un bloque cada ~3s, así que el silencio de bloques es una señal clara de desconexión.
