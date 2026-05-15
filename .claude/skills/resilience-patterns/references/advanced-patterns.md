# Advanced Resilience Patterns — CryptoDuels Worker

Patrones avanzados que complementan el main skill. Cargar solo cuando implementes
hedged requests, retry budget, DLQ de WebSocket, o retry de VRF callback.

---

## Hedged Requests

Un **hedged request** envía la misma llamada a dos endpoints en paralelo después
de un pequeño delay y acepta el primero que responda. Reduce la latencia del
percentil 99 (los "long tails") sin duplicar toda la carga.

```
t=0ms   → request A  → Alchemy RPC
t=50ms  → request B  → Chainstack RPC (hedge si A no respondió)
t=?     → primero en responder gana; el otro se cancela
```

```typescript
/**
 * Hedged RPC read: lanza request secundario si el primario
 * no responde en `hedgeAfterMs`.
 * SOLO para lecturas idempotentes (eth_call, getLogs, etc.)
 * NUNCA para escrituras (createDuel, operator txs).
 */
async function hedgedRpcRead<T>(
  primary: () => Promise<T>,
  secondary: () => Promise<T>,
  hedgeAfterMs = 50,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;

    const settle = (value: T) => {
      if (!settled) { settled = true; resolve(value); }
    };
    const fail = (err: unknown) => {
      if (!settled) { settled = true; reject(err); }
    };

    // Launch primary immediately
    primary().then(settle).catch(fail);

    // Launch hedge after delay
    setTimeout(() => {
      if (!settled) secondary().then(settle).catch(() => { /* primary wins or already failed */ });
    }, hedgeAfterMs);
  });
}
```

**Restricciones CryptoDuels:**
- Solo `publicClient` reads. NUNCA `walletClient` (operator txs son NO idempotentes).
- `hedgeAfterMs` = 50ms es conservador. Ajustar según p75 real del primary.
- Cobrar a ambos proveedores cuando el hedge se lanza — no usar en llamadas de alta frecuencia
  sin medir el impacto en cuota.

---

## Retry Budget (Rate Cap)

Un **retry budget** limita el número de reintentos por ventana de tiempo.
Sin él, un componente caído puede consumir toda la capacidad con reintentos.

```typescript
/**
 * RetryBudget: permite máx `maxRetries` reintentos por `windowMs`.
 * Usar uno por subsistema (rpc, redis), no global.
 */
class RetryBudget {
  private count = 0;
  private windowStart = Date.now();

  constructor(
    private readonly maxRetries: number,
    private readonly windowMs: number,
  ) {}

  canRetry(): boolean {
    const now = Date.now();
    if (now - this.windowStart > this.windowMs) {
      this.count = 0;
      this.windowStart = now;
    }
    if (this.count >= this.maxRetries) return false;
    this.count++;
    return true;
  }
}

// Instancias separadas por subsistema
export const rpcRetryBudget   = new RetryBudget(30, 60_000); // 30/min
export const redisRetryBudget = new RetryBudget(20, 60_000); // 20/min
```

Integración con cockatiel `handleAll`:

```typescript
import { retry, handleWhenResult } from 'cockatiel';

const rpcRetry = retry(
  handleWhenResult(() => rpcRetryBudget.canRetry()),
  { maxAttempts: 3, backoff: new ExponentialBackoff() },
);
```

**Señal de alerta**: si el budget se agota en <30s, el subsistema está en fallo continuo.
Loguear `budget_exhausted` como evento estructurado y abrir circuit breaker manualmente.

---

## Timeout Budget Propagation

En lugar de timeouts fijos por capa, propagar un **deadline absoluto** desde el
borde del sistema hacia adentro. Cada capa consume del mismo presupuesto.

```typescript
interface DeadlineContext {
  deadline: number; // epoch ms
  remaining(): number;
  signal(): AbortSignal;
  expired(): boolean;
}

function createDeadline(totalMs: number): DeadlineContext {
  const deadline = Date.now() + totalMs;
  return {
    deadline,
    remaining: () => Math.max(0, deadline - Date.now()),
    signal: () => AbortSignal.timeout(Math.max(1, deadline - Date.now())),
    expired: () => Date.now() >= deadline,
  };
}

// Uso: llamada WS con 30s budget total
async function handleWsMessage(msg: WsMessage): Promise<void> {
  const ctx = createDeadline(30_000); // 30s budget total

  // Lectura RPC: usa fracción del budget
  const block = await rpcPolicy.execute(
    (s) => publicClient.getBlockNumber({ signal: ctx.signal() }),
  );

  if (ctx.expired()) throw new Error('deadline exceeded before Redis');

  // Redis: usa lo que queda
  await redis.get(key, { signal: ctx.signal() });
}
```

**Regla CryptoDuels**: operaciones que mueven fondos (deposit confirm, duel resolve) → budget 30s.
Lecturas de estado → budget 10s. Health checks → budget 5s.

---

## Dead Letter Queue para Mensajes WS Perdidos

Cuando el worker no puede procesar un mensaje WS crítico después de N intentos,
guardarlo en una DLQ en Redis para revisión manual o reprocess automático.

```typescript
const DLQ_KEY = 'ws:dlq';
const DLQ_MAX = 1000; // cap para evitar memoria infinita

interface DlqEntry {
  messageId: string;
  payload: unknown;
  failedAt: string;       // ISO timestamp
  reason: string;
  attempts: number;
}

async function sendToDlq(entry: DlqEntry): Promise<void> {
  // LPUSH + LTRIM para mantener los últimos N mensajes
  await redis.lPush(DLQ_KEY, JSON.stringify(entry));
  await redis.lTrim(DLQ_KEY, 0, DLQ_MAX - 1);

  // Log estructurado obligatorio (CLAUDE.md: todo movimiento de fondos)
  logger.error({
    action: 'ws_dlq_push',
    messageId: entry.messageId,
    reason: entry.reason,
    attempts: entry.attempts,
    timestamp: entry.failedAt,
  });
}

// Wrapper para mensajes críticos con DLQ fallback
async function processWithDlq(
  messageId: string,
  payload: unknown,
  handler: (payload: unknown) => Promise<void>,
  maxAttempts = 3,
): Promise<void> {
  let lastError: unknown;
  for (let i = 1; i <= maxAttempts; i++) {
    try {
      await handler(payload);
      return;
    } catch (err) {
      lastError = err;
      if (i < maxAttempts) await sleep(200 * 2 ** (i - 1)); // simple backoff
    }
  }
  await sendToDlq({
    messageId,
    payload,
    failedAt: new Date().toISOString(),
    reason: String(lastError),
    attempts: maxAttempts,
  });
}
```

**¿Qué va a la DLQ?**
- Confirmaciones de depósito que no pueden emitirse al cliente (cliente desconectado y no reconectó).
- Resultados de VRF que llegan tarde (duel ya expirado on-chain pero worker no lo sabe).
- Mensajes de estado de duelo durante ventana de draining.

**¿Qué NO va a la DLQ?** Errores de validación, mensajes malformados, auth failures — esos se descartan con log.

---

## VRF Callback Retry — Late Delivery

El VRF callback puede llegar tarde (oracle congestionado, gas spike en Ronin L2).
La estrategia es esperar con timeout progresivo antes de escalar.

```
VRF request submitted
      │
      ▼
t=0s  → duel WAITING_VRF
      │
      ▼
t=30s → primer check: ¿llegó callback on-chain?
      │ no
      ▼
t=60s → segundo check; broadcast WS duel:waiting_result a players
      │ no
      ▼
t=120s → tercer check; alert ops + retry submitVrfRequest si idempotente
      │ no
      ▼
t=180s → enviar a DLQ + marcar duel STUCK; cancelDuel disponible on-chain
```

```typescript
const VRF_CHECK_INTERVALS = [30_000, 60_000, 120_000, 180_000]; // ms desde submit

async function monitorVrfCallback(
  duellId: string,
  vrfRequestId: bigint,
): Promise<void> {
  for (const delayMs of VRF_CHECK_INTERVALS) {
    await sleep(delayMs);

    const resolved = await rpcPolicy.execute(() =>
      isVrfCallbackOnChain(duellId, vrfRequestId),
    );
    if (resolved) return; // happy path

    const elapsed = VRF_CHECK_INTERVALS.indexOf(delayMs);

    if (elapsed >= 1) {
      // Notificar players
      wsServer.broadcast(duellId, { type: 'duel:waiting_result', duellId });
    }
    if (elapsed >= 2) {
      // Alert ops — log estructurado
      logger.error({ action: 'vrf_late', duellId, vrfRequestId: String(vrfRequestId) });
    }
  }

  // Después de todos los checks: marcar como stuck
  await markDuelStuck(duellId);
  await sendToDlq({
    messageId: `vrf:${duellId}`,
    payload: { duellId, vrfRequestId: String(vrfRequestId) },
    failedAt: new Date().toISOString(),
    reason: 'VRF callback not received after 180s',
    attempts: VRF_CHECK_INTERVALS.length,
  });
}
```

**Invariante**: un duel `STUCK` sigue siendo cancelable on-chain por el jugador via `cancelDuel()`.
El worker no bloquea el fondo — solo registra el estado para revisión.

---

## Cross-References

| Patrón | Dónde usar |
|---|---|
| Hedged requests | Lecturas críticas de timing (VRF status check, block number para health) |
| Retry budget | Junto con `cockatiel` retry para evitar storms en outages largos |
| Timeout budget | WS message handlers, operaciones que mueven fondos |
| DLQ | Mensajes WS no entregables, VRF late delivery, confirmaciones de depósito perdidas |
| VRF callback retry | `duel-state-recovery` skill para lógica de reconstrucción |
