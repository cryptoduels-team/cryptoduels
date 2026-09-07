---
name: saga-orchestration
description: >-
  Saga orchestration pattern for CryptoDuels multi-step flows.
  Covers four sagas: Deposit, Withdraw (observer), Duel create+match, Cancel (observer).
  Orchestrator-based sagas with compensation actions, NEVER-PAUSE rule for user-initiated
  on-chain flows, event-driven observer flows, idempotency by eventKey (txHash:logIndex),
  JSON structured logs for fund-moving steps, outbox pattern for Redis+WS delivery,
  DLQ/stuck-saga handling, saga state persistence in Redis, and durable execution decision.
  viem 2.56.3 (latest; 2.56.2 defensive fixes for hex odd-length and isHash), gas estimation Math.round.
  Zod 4.4.3 catch handling. ioredis v6 pub/sub behavior update.
  Triggers on saga, orchestration, compensation, rollback, multi-step, distributed
  transaction, duel flow, timeout, recovery, step, deposit, withdraw.
  Redis 8.10 compact hashes, stringNumbers, 8.10.1 security patch, ioredis-mock deprecated.
trigger: "cuando se implementan flujos multi-paso con compensación"
scope: backend
auto_invoke:
  - "Implementing multi-step duel creation flow"
  - "Handling VRF timeout with compensation"
  - "Designing rollback for failed transactions"
  - "Persisting saga state for crash recovery"
  - "Deposit or withdraw flow implementation"
allowed-tools: Read Edit Write Glob Grep Bash
metadata:
  filePattern:
    - "**/saga*"
    - "**/orchestrator*"
    - "**/duel-flow*"
    - "**/compensation*"
    - "**/deposit*"
    - "**/withdraw*"
  priority: 75
---

## Context Economy

> **Lazy-load rule**: Only read `references/saga-examples.md` when implementing the orchestrator, compensation actions, or state persistence.

> Verificado: 2026-09-08. Cuatro sagas documentadas. NEVER-PAUSE rule. eventKey idempotency, JSON logs, outbox y DLQ. Industry 2026: orchestration default para flujos >4 steps con branching; observer flows sin saga state machine. viem 2.56.3 estable (sin deprecations para APIs de saga; 2.56.2 fix defensivo hexToBigInt/hexToNumber odd-length [PR](https://github.com/wevm/viem/pull/4913) e isHash false positive [PR](https://github.com/wevm/viem/pull/5042); 2.55.11 withRetry fix, 2.55.13 expiring nonces fix). Zod 4.4.3 estable (catch handling fix, `.merge()` → `.extend()`, `z.undefined()` required). ioredis v6.0.0 estable (RESP3 default, pub/sub concurrent, stringNumbers, himport). Redis 8.10+ compact hashes para saga state con schema compartido. Redis 8.10.1 security patch — verificar con `INFO server` post-deploy.

# Saga Orchestration — CryptoDuels

## 1. Catálogo de flujos

CryptoDuels tiene **dos flujos orquestados** (el worker firma y coordina) y **dos flujos observados** (el usuario actúa on-chain, el worker solo reacciona).

| Flujo | Tipo | Worker firma | Compensación posible |
|-------|------|-------------|---------------------|
| Deposit | Orquestado | Sí (`transferFrom`) | Sí (pasos previos) |
| Duel create + match | Orquestado | Sí (`createDuel`, `resolveDuel`) | Sí (`cancelDuel`) |
| Withdraw | Observado | NO — NEVER-PAUSE | N/A |
| Cancel duel (VRF stuck) | Observado | NO — NEVER-PAUSE | N/A |

**Flujos observados no son sagas** en sentido estricto: no hay estado de saga en Redis, no hay compensación. Son event listeners que ajustan estado off-chain cuando el usuario actúa on-chain.

---

## 2. NEVER-PAUSE Rule (crítica)

> El worker **nunca firma transacciones en nombre del usuario** para withdraw ni cancelDuel. El usuario llama estos métodos directamente on-chain. El worker solo escucha el evento y actualiza estado.

**Flujos con NEVER-PAUSE:**

| Flujo | Motivo | Qué hace el worker |
|-------|--------|-------------------|
| Withdraw | Usuario llama `withdraw()` on-chain | Escucha `Withdrawn` event → ajusta Redis → notifica WS |
| Cancel duel (stuck VRF) | Usuario llama `cancelDuel()` on-chain | Escucha `DuelCancelled` event → ajusta Redis → notifica WS |

**Por qué nunca pausar:**
- No hay estado de saga → no hay nada que reanudar
- La acción on-chain ya ocurrió; el worker es un observador puro
- Intentar firmar en nombre del usuario requeriría su clave privada (imposible y no deseable)
- Si el worker cae, al reiniciar: `SCAN saga:*` no encuentra nada para estos flujos; basta con re-sincronizar balances desde el contrato

**Patrón de implementación para observer flows:**

```typescript
// Observer flow: sin saga state, sin compensación
vaultContract.watchEvent.Withdrawn({}, async ({ args, transactionHash, logIndex }) => {
  const eventKey = `${transactionHash}:${logIndex}`;
  if (await redis.sismember('processed:events', eventKey)) return; // idempotente

  await redis.decrby(`balance:${args.player}`, args.amount.toString());
  await redis.sadd('processed:events', eventKey);
  wsNotify(args.player, { type: 'withdraw:confirmed', amount: args.amount });

  structuredLog({ action: 'withdraw_observed', playerId: args.player, amount: args.amount, txHash: transactionHash });
});
```

---

## 3. Tablas de compensación por saga

### 3a. Saga Deposit

| # | Step | Execute | Compensate |
|---|------|---------|------------|
| 1 | `approveCheck` | Verificar allowance USDC suficiente | — (solo lectura) |
| 2 | `transferFrom` | Operator llama `transferFrom` on-chain | Operator llama `transfer` devolviendo USDC al jugador |
| 3 | `waitDeposited` | Escuchar `Deposited` event on-chain | Si timeout: verificar balance en contrato; alertar si drifted |
| 4 | `updateBalance` | Incrementar balance Redis del jugador | Revertir incremento Redis |
| 5 | `notifyClient` | WS push `deposit:confirmed` | — (best-effort, no compensación) |

### 3b. Saga Withdraw — OBSERVER FLOW (no hay estado de saga)

El usuario llama `withdraw()` on-chain directamente. El worker escucha `Withdrawn` y ajusta Redis. Ver sección 2.

### 3c. Saga Duel create + match

| # | Step | Execute | Compensate |
|---|------|---------|------------|
| 1 | `lockPlayers` | Adquirir mutex para ambos jugadores | Liberar mutex de ambos jugadores |
| 2 | `createDuel` | Operator firma `createDuel` on-chain | Operator firma `cancelDuel` on-chain |
| 3 | `waitVRF` | Suscribir a `RandomnessFulfilled` event | Timeout → operator firma `cancelDuel` on-chain |
| 4 | `resolveDuel` | Calcular ganador del VRF seed; operator firma `resolveDuel` | Intervención manual (no debería fallar) |
| 5 | `waitResolved` | Escuchar `DuelResolved` event | — (idempotency check: si ya resolved, skip) |
| 6 | `adjustBalances` | Actualizar balances Redis ganador/perdedor | Revertir Redis (antes de notify) |
| 7 | `notifyPlayers` | WS push resultado a ambos clientes | — (best-effort) |
| 8 | `unlockPlayers` | Liberar mutex de ambos jugadores | — (siempre se ejecuta) |

**Compensation order on failure at step N:** N−1 → N−2 → … → 1 (reverse).

### 3d. Cancel duel (VRF stuck) — OBSERVER FLOW (no hay estado de saga)

Tras timeout, el usuario llama `cancelDuel()` on-chain. El worker escucha `DuelCancelled` event y ajusta Redis. Ver sección 2.

> **Nota:** el timeout VRF dentro de la saga `createDuel+match` (step 3) sí tiene compensación porque el worker inició el flujo. Es distinto del cancel del usuario.

---

## 4. Orchestrator vs Choreography

CryptoDuels usa **orchestrator** (coordinador central).

| Factor | Orchestration (elegido) | Choreography |
|--------|------------------------|-------------|
| Control flow | Centralizado | Distribuido en event handlers |
| Debuggability | Fácil — un solo lugar | Difícil — trazar cadenas de eventos |
| Timeout handling | Orchestrator controla | Cada servicio gestiona el suyo |
| Crash recovery | Un Redis store a escanear | Estado disperso |
| Mejor para | Single-process, orden estricto | Microservicios, high throughput |

**Por qué orchestrator:** worker single-process, orden estricto (VRF after on-chain create), un único store Redis en arranque.

---

## 5. Saga Step Interface

```typescript
interface SagaStep<TContext> {
  name: string;
  execute(ctx: TContext): Promise<void>;
  compensate(ctx: TContext): Promise<void>;
}
```

Ambos `execute` y `compensate` deben ser **idempotentes**. Verificar estado on-chain antes de ejecutar (un crash previo puede haber completado el step).

Full implementation: `references/saga-examples.md`

---

## 6. Idempotencia por eventKey

Cada evento on-chain tiene una clave única: `eventKey = ${txHash}:${logIndex}`.

```typescript
const eventKey = `${transactionHash}:${logIndex}`;
if (await redis.sismember('processed:events', eventKey)) return;
// ... procesar ...
await redis.sadd('processed:events', eventKey);
await redis.expire('processed:events', 7 * 24 * 3600); // TTL 7 días
```

**Reglas por step:**
- `createDuel`: query on-chain si `duelId` ya existe → skip tx, marcar step done
- `cancelDuel` (compensación): query duel status on-chain; si `CANCELLED`, skip
- `resolveDuel`: check duel status antes de resolver; si `COMPLETED`, skip
- Observer flows: `SISMEMBER` en Redis con `eventKey` antes de cualquier write

Cross-ref: `idempotency-patterns` para checklist completo y estrategias de deduplicación.

---

## 7. JSON Logs estructurados (obligatorios para movimientos de fondos)

> Regla AGENTS.md: log JSON estructurado para **toda operación que mueva fondos**: `action`, `playerId`, `amount`, `txHash`, `timestamp`.

```typescript
// Forma mínima obligatoria para steps que mueven fondos
function structuredLog(entry: {
  action: string;       // 'deposit_transfer' | 'duel_created' | 'duel_resolved' | 'withdraw_observed' | ...
  playerId: string;
  amount: string;       // en USDC base units (string, no BigInt — seguro para JSON)
  txHash: string;
  timestamp: string;    // ISO 8601
  sagaId?: string;      // incluir en flows orquestados
  extra?: Record<string, unknown>;
}) {
  console.log(JSON.stringify(entry));
}
```

**Steps que DEBEN loguear:**

| Step | `action` |
|------|----------|
| Deposit `transferFrom` ejecutado | `deposit_transfer` |
| Deposit balance Redis actualizado | `deposit_balance_updated` |
| Duel `createDuel` tx confirmada | `duel_created` |
| Duel `resolveDuel` tx confirmada | `duel_resolved` |
| Duel balances Redis ajustados | `duel_balances_adjusted` |
| Withdraw observado (`Withdrawn` event) | `withdraw_observed` |
| Compensación `cancelDuel` ejecutada | `duel_cancelled_compensation` |

---

## 8. Outbox pattern — Redis balance + WS notify

El par **"actualizar Redis balance + enviar WS notification"** debe ser atómico desde la perspectiva del cliente. Solución: patrón outbox ligero sobre Redis.

```
[step execute] → MULTI/EXEC: { balance update + outbox:push(event) }
                                         ↓
                               [publisher loop] → WS notify + outbox:ack
```

**Implementación con Redis Streams:**
- `XADD outbox:ws {type, playerId, payload}` dentro del mismo pipeline que el balance update
- Publisher lee `XREAD` y envía WS; usa `XACK` para confirmar
- Si el worker cae entre write y WS notify: al reiniciar, `XREAD` entrega eventos no ACK

**Cuándo aplica en CryptoDuels:**
- `updateBalance` (deposit saga) + `notifyClient`
- `adjustBalances` (duel saga) + `notifyPlayers`
- Observer flows withdraw/cancel

Esto garantiza que un crash entre "balance updated" y "WS sent" no deja al cliente sin notificación.

---

## 9. Timeout Handling (VRF)

```typescript
// Inside waitVRF.execute()
const result = await Promise.race([
  vrfCallbackPromise(ctx.vrfRequestId),
  sleep(VRF_TIMEOUT_MS).then(() => { throw new VrfTimeoutError(); }),
]);
```

**Timeout recomendado:** 120s (VRF Ronin típicamente <30s en práctica).

| Error type | Acción |
|-----------|--------|
| `VrfTimeoutError` | Compensar (cancelDuel on-chain) |
| `TxRevertError` | Compensar (step falló) |
| Network/RPC timeout | Retry con backoff (transitorio) |
| `NonceTooLow` | Retry con nonce bumped |

---

## 10. Saga State Persistence (Redis)

**Key:** `saga:duel:{duelId}` (solo flujos orquestados; observer flows no tienen saga state)
**Value (Redis Hash):**

```
status      running | compensating | completed | compensated | failed | failed-needs-manual
currentStep 0..N
startedAt   ISO timestamp
sagaId      uuid
context     JSON (duelId, player1, player2, entryAmount, vrfRequestId)
```

**Lifecycle:**
1. Saga start → `SET` con TTL 24h
2. Tras cada `execute` exitoso → update `currentStep`
3. Compensación start → `status: 'compensating'`
4. Completado → `status: 'completed'` (TTL reduce a 1h)
5. Worker restart → `SCAN saga:*` para `running | compensating` → resume o compensar

### 10a. Redis 8.10+ — Compact Hashes

> Source: [Redis 8.10.0 release](https://github.com/redis/redis/releases/tag/8.10.0)

Redis 8.10 introduce **compact hashes**: una nueva encoding para hashes que almacena los field names una sola vez para keys con schema compartido, reduciendo el memory usage ~30% en keys con schema compartido.

**Aplicación a CryptoDuels:** Las saga keys `saga:duel:{duelId}` comparten un schema fijo (`status`, `currentStep`, `startedAt`, `sagaId`, `context`). Cuando Railway actualice el Redis provisioned a 8.10+, ioredis automáticamente usará la encoding compact para este patrón de hash — no se requiere código ni configuración adicional.

**Impacto en memoria:** Para ~100 sagas concurrentes con schemas idénticos, el ahorro es ~30% vs hash encoding clásica. No afecta latencia ni compatibilidad (ioredis envía HSET como antes; la optimization es server-side).

```
// ioredis no requiere cambio — usa HSET/HGET como antes.
// Redis 8.10+ detecta schema compartido y aplica compact encoding automáticamente.
// Verificar con: HINFO saga:duel:0x123...
//   → encoding: "compact" si Redis 8.10+ aplica
//   → encoding: "quicklist" si Redis 7.x o anterior
```

### 10b. Redis 8.10.1 — Security Patch

> Source: [Redis 8.10.1 release](https://github.com/redis/redis/releases/tag/8.10.1)

Redis 8.10.1 (2026-08-17) incluye 10+ CVEs criticos incluyendo RCE via RDB payload malicioso y TLS auth bypass. Railway actualiza provisioned instances automaticamente pero se debe verificar con `INFO server` post-deploy para confirmar version:

```typescript
// Post-deploy check en Railway
await redis.info('server');
// Verificar que redis_version >= 8.10.1 y no hay CVEs abiertos
```

---

## 11. DLQ y stuck sagas

La compensación puede fallar. Tratar compensation failures como **ciudadanos de primera clase**.

**Estado `failed-needs-manual`:**
- Si la operación movió USDC al ganador (post-`resolveDuel`) y falla algo posterior: NO compensar automáticamente. Marcar `status: failed-needs-manual` y emitir alerta.
- Una compensación errónea de USDC ya pagado produce corrupción contable.

**Dead-letter queue en Redis:**

```typescript
// En compensate() que falla
await redis.lpush('dlq:sagas', JSON.stringify({
  sagaId,
  failedStep: step.name,
  error: err.message,
  context,
  timestamp: new Date().toISOString(),
}));
await structuredLog({ action: 'saga_compensation_failed', sagaId, step: step.name, ... });
// Alertar vía Sentry / monitoring
```

**Monitorizar `dlq:sagas`:** profundidad > 0 = inconsistencia acumulándose. Alertar en Sentry y revisar manualmente.

**Regla:** compensación fallida → DLQ + alerta + `status: failed-needs-manual`. Nunca silenciar.

---

## 12. Compensation Semantics — Business-Aware Undo

> Verificado: 2026-07-11. Consenso industry: compensation NO es rollback técnico — es operación de negocio que ejecuta en un mundo que ya cambió.

| Concepto | Rollback (DB) | Compensation (saga) |
|----------|--------------|---------------------|
| Modelo | Snapshot/undo atómico | Operación de negocio nueva con efectos reales |
| Visibilidad intermedia | Otros no ven estado parcial | Otros pueden haber leído estado parcial |
| Reversibilidad | Total | Parcial — el efecto queda en logs/eventos |
| En CryptoDuels | (no aplica off-chain) | `cancelDuel` tx + `EscrowReturned` event on-chain |

**Acciones irreversibles — semantic compensation:**

| Acción irreversible | Semantic compensation |
|--------------------|----------------------|
| USDC ya transferido a ganador | `failed-needs-manual` + alerta ops |
| WS notification enviada | Enviar mensaje correctivo nuevo |
| Subgraph entity ya indexada | Emitir evento de corrección |
| VRF seed ya consumida | Usar seed determinísticamente |

---

## 13. Eventual Consistency Window

**Ventana típica en CryptoDuels:**
- Step normal: <500ms entre execute y posible compensate
- VRF timeout path: hasta 120s + tiempo `cancelDuel` tx (~3-5s en Ronin)

**Mitigaciones:**
1. Frontend usa `useWatchEvent` para `DuelCancelled` — invalida cache automáticamente
2. WS protocol incluye `correlationId` por saga — clientes correlacionan `duel:created` con `duel:cancelled`
3. Subgraph emite `DuelLifecycle` agregado que indexa estado final, no intermedios

---

## 14. Durable Execution — Decisión arquitectónica

> Verificado: 2026-07-11. Temporal y Restate son "enterprise default" en 2026. Netflix, Stripe, Coinbase usan Temporal.

| Approach | Pros | Contras para CryptoDuels |
|----------|------|--------------------------|
| **Custom + Redis** (elegido) | Sin infra extra, control total, ~400 líneas | Recovery manual, no replay, debug menos visual |
| **Temporal** | Event history, replay automático, retries declarativos, UI inspector | +Temporal Server, +cluster mgmt, $200-900/mes self-hosted |
| **Restate** | Más ligero que Temporal | Menos maduro (2026), comunidad pequeña |

**Decisión CryptoDuels (2026-04):** custom + Redis. Razones:
- Worker single-process (no coordinación distribuida)
- Volumen (~100s sagas/día Saigon) cabe en Redis
- Steps on-chain dominan latencia (~3-5s) — overhead Temporal no justificado
- Equipo 1 dev — Temporal añade superficie operacional significativa

**Trigger para reconsiderar Temporal:**
- Workflows multi-día (torneos con stakes vencidos)
- Múltiples workers con coordinación (post-MVP)
- Compliance exige event history queryable

---

## 15. Anti-Patterns

| Anti-pattern | Problema |
|-------------|---------|
| No compensation definida para un step | Saga no puede hacer rollback — estado parcial en fallo |
| Compensar una acción irreversible automáticamente | USDC ya pagado → corrupción contable |
| Saga sin timeout en esperas async | VRF nunca llega → saga colgada forever, fondos bloqueados |
| Sin state persistence | Worker crash → sagas in-flight perdidas, fondos bloqueados on-chain |
| Compensar en orden incorrecto | Step 2 comp depende de que step 1 esté intacto |
| Compensation que falla silenciosamente | Fondos atascados, sin alerta |
| Sin idempotency checks | Retry tras crash crea duelos duplicados on-chain |
| Compartir saga state entre runs concurrentes | Dos sagas para el mismo jugador se solapan |
| Sin correlation ID / sagaId | No se puede trazar flujo multi-step en logs |
| Usar saga para flujos síncronos cortos | Overhead no justificado para operaciones sub-segundo |
| Contexto mutable por referencia | Mutaciones de step sangran en contexto de compensación |
| God orchestrator (lógica de dominio adentro) | Cualquier cambio de regla rompe la saga |
| Tratar compensation como DB rollback | Olvidar eventos ya emitidos / lecturas externas inconsistentes |
| DLQ ignorada | `dlq:sagas` depth > 0 = inconsistencia acumulándose silenciosamente |
| Observer flows implementados como sagas | Withdraw/Cancel son NEVER-PAUSE; añadir saga state es un error de diseño |

---

## 16. Reference Map

| Skill / Pattern | Relación con Saga |
|----------------|------------------|
| `state-machine-patterns` | Duel status transitions mapean a saga steps |
| `idempotency-patterns` | Cada step debe ser idempotente; eventKey protocol |
| `operator-wallet-management` | createDuel y cancelDuel usan operator tx pipeline; gas estimation con `Math.round` (viem 2.56.3) para precision en fee calculation; expiring nonces fix aplica a nonce management de saga compensations |
| `concurrency-patterns` | Player mutex (lockPlayers step) |
| `resilience-patterns` | Retry con backoff para errores transitorios antes de compensar |
| `event-driven-architecture` | Typed event bus; observer flows usan este bus |
| `data-validation-patterns` | Zod schemas para sagas — `.extend()` reemplaza `.merge()`; validar payloads de saga steps y contextos |
| `redis-patterns` | Redis data structures — sorted sets para leaderboards, streams para outbox, SETNX para mutex |

Full code examples: `references/saga-examples.md`

---

## 17. Zod 4.4 Breaking Changes (aplica a saga schemas)

> Source: Zod 4.4.0 changelog — [github.com/colinhacks/zod](https://github.com/colinhacks/zod)

Dos breaking changes que afectan schemas en worker saga:

### 17a. `.merge()` deprecado — usar `.extend()`

`.merge()` lanza si el receptor tiene `.refine()`. En saga context schemas (ej. `DuelContext` extendido con VRF data), reemplazar con `.extend()`:

```typescript
// ANTES (depreca en Zod 4.4+)
const extendedSchema = baseSchema.merge(refinedSchema);

// DESPUES (Zod 4.4+)
const extendedSchema = baseSchema.extend(refinedSchema.shape);
// o con refinement preservada:
const extendedSchema = baseSchema.safeExtend(refinedSchema.shape);
```

### 17b. `z.undefined()` hace propiedad OBLIGATORIA

`z.undefined()` ahora marca la propiedad como `required` en el schema. Para campos opcionales de saga state como `error?: string` o `vrfRequestId?: string`, usar `z.string().optional()` en vez de `z.string().or(z.undefined())` o `.merge()` con `z.undefined()`.

### 17c. Fix catch handling (regresion 4.4.3)

Correccion para `catch()` handling de keys ausentes en objetos. Si se usan `.catch()` en schemas de saga step inputs, verificar que valores por defecto no enmascaren errores de validacion reales.

**Action required:** Revisar todos los schemas Zod en `apps/worker/src/saga/` y reemplazar `.merge()` por `.extend()`/`.safeExtend()`. Verificar `z.undefined()` usage en saga state schemas.

---

## 18. viem 2.56.x — Patches defensivos (CRITICAL para decode de eventos)

> Source: [viem releases](https://github.com/wevm/viem/releases)

### 18a. hexToBigInt/hexToNumber odd-length fix (viem 2.56.2)

**Impacto en saga:** Los eventos on-chain (DuelResolved, Deposited, Withdrawn) contienen valores hex que pueden tener odd-length en edge cases. El fix evita que `hexToBigInt`/`hexToNumber` lancen en estos casos — defensivo para `parseEventLogs` en los step `waitResolved`/`waitDeposited`.

- PR: https://github.com/wevm/viem/pull/4913

### 18b. isHash false positive fix (viem 2.56.2)

Correccion en `isHash` que aceptaba strings no-hex como hashes. No afecta directamente sagas pero es defensivo para validacion de `txHash` en event keys.

- PR: https://github.com/wevm/viem/pull/5042

### 18c. withRetry fix (viem 2.55.11)

`withRetry` ya no se cuelga cuando la callback de `shouldRetry` o `retry delay` lanza una excepcion.

**Impacto en saga:** Las compensaciones con retry logic (ej. retry de `cancelDuel` tras RPC timeout) ya no pueden colgarse infinitamente si la callback de retry lanza. Esto es CRITICAL para la saga compensation path — el timeout → retry → cancelDuel flow ahora es robusto a exceptions en las callbacks.

```typescript
// ANTES: conRetry podia colgarse si shouldRetry throw
const result = await withRetry({
  shouldRetry: (err) => { return err.code === 'RPC_TIMEOUT'; },
  retryDelay: (attempt) => { return attempt * 1000; },
  fn: () => sendTransaction(tx),
});

// DESPUES (2.55.11+): safe — exceptions en callbacks son propagadas
```

**Action required:** No breaking change — el comportamiento existente mejora. Verificar que las callbacks de `shouldRetry`/`retryDelay` en saga compensation code no asumen que no pueden lanzar.

- PR: https://github.com/wevm/viem/pull/4949

### 18d. Expiring nonces fix (viem 2.55.13)

Los nonces expirantes ya no consumen slots secuenciales en la nonce queue.

**Impacto en saga:** La saga nonce management (nonce queue para operator wallet) puede tener gaps si un nonce expira. Antes, cada nonce expirante consumia un slot, causando que los nonces posteriores se retrasaran innecesariamente. Ahora, los nonces expirados se skippean sin consumir slots.

**Action required:** Verificar que la saga nonce queue no asume que los nonces se consumen secuencialmente sin gaps. Si se usa `nonceManager` con expiracion, los gaps son ahora normales.

- PR: https://github.com/wevm/viem/pull/4967

---

## 19. ioredis v6 — pub/sub behavior update

> Source: [ioredis v6 release notes](https://github.com/redis/ioredis/releases)

### 19a. RESP3 default + commands while subscribed

ioredis v6 usa RESP3 como protocolo por defecto. Una consecuencia clave: **pub/sub permite enviar comandos mientras se esta subscribed** a un canal.

**Impacto en saga Redis persistence:** Los saga steps que escriben a Redis (state persistence, outbox pattern, DLQ) mientras pueden estar escuchando eventos on-chain via pub/sub — en ioredis v5, estos operations eran secuenciales (no se podia enviar comandos durante subscribe). En v6, son concurrentes.

**Action required:**
- Verificar que los saga event listeners que hacen `XADD`/`SADD`/`LPUSH` no asumen que el Redis connection esta bloqueado por el pub/sub listener
- Si se usa `redis.subscribe()` con handlers que hacen writes: los writes ahora son concurrentes, no secuenciales — verificar race conditions
- El `MULTI/EXEC` pipeline pattern del outbox (seccion 8) sigue siendo seguro — Redis ejecuta los comandos atomicamente independientemente del protocolo

### 19b. stringNumbers — BigInt scores (USDC base units)

> Source: [ioredis v6.0.0 release](https://github.com/redis/ioredis/releases/tag/v6.0.0)

ioredis v6.0.0 serializa large integers en notacion decimal en vez de hex. Con `stringNumbers: true` (default en RESP3), los resultados de `ZSCORE` con large integers (USDC base units como `10000000` para $10 USDC) se devuelven como strings `"10000000"` en vez de `10000000` (number) o `"0x989680"` (hex).

**Impacto en saga:** Si se usan sorted sets para leaderboards de duelos por tier (score = entry amount en USDC base units), los scores se reciben como strings. Convertir a BigInt antes de operaciones aritmeticas:

```typescript
const score = await redis.zscore('leaderboard:tier:1', playerId);
if (score !== null) {
  // stringNumbers: true → score es string, NO number
  const amount = BigInt(score); // ✅ correcto
  // const amount = Number(score); // ❌ puede perder precision para amounts grandes
}
```

No breaking change — el comportamiento previo (numeros plain) seguira funcionando pero las floats de precision pierden large integers. La conversion explicita a BigInt es la practica recomendada para USDC amounts.

### 19c. ioredis-mock deprecated

> Source: [ioredis-mock repo (deleted)](https://github.com/SamVerschueren/ioredis-mock) — 404 since 2023

`ioredis-mock` esta sin mantenimiento activo desde 2023 y el repositorio fue eliminado. No usar en tests de saga.

**Alternativa:** usar `vi.mock('ioredis')` con mocks manuales + testcontainers para integration tests de Redis. Ver skill `vitest-worker-testing` para patrones de mock ioredis.
