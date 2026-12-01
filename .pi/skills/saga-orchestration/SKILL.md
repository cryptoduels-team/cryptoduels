---
name: saga-orchestration
description: >-
  Saga orchestration pattern for CryptoDuels multi-step flows.
  One orchestrated saga (Duel create+match) plus three observer flows (Deposit, Withdraw, Cancel).
  Orchestrator-based saga with compensation actions, NEVER-PAUSE rule for user-initiated
  on-chain flows, event-driven observer flows, idempotency by eventKey (txHash:logIndex),
  JSON structured logs for fund-moving steps, outbox producer for Redis+WS delivery,
  DLQ/stuck-saga handling, saga state persistence in Redis, durable execution.
  viem 2.57.16 pin (2.58.4 latest). Zod 4.6.7. ioredis 6.1.0 latest (pin
  ^6.0.0) pub/sub.
  Effect 4.1.4 pin exact (4.1.7 latest, floor 4.1.3 for race-loser termination — pin >= floor: liquida al loser nativamente).
  Triggers on saga, orchestration, compensation, rollback, multi-step, distributed
  transaction, duel flow, timeout, recovery, step, deposit, withdraw.
  Redis 8.2.11 deployed / 8.12.0 upstream, compact hashes, XREAD MAXCOUNT/MAXSIZE.
trigger: "cuando se implementan flujos multi-paso con compensación"
scope: backend
auto_invoke:
  - "Implementing multi-step duel creation flow"
  - "Handling createDuel timeout with compensation"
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

> **Refresh 2026-11-24 (deep, familia on-chain worker)** — solo deltas de versión, sin breaking:
>
> - `viem` latest **2.58.4** (2026-11-21); 2.58.1–2.58.4 son patch-only. En 2.58.1: `unsubscribe` de clientes WS/IPC ya no cuelga con fallos de socket o respuesta perdida ([#5584](https://github.com/wevm/viem/pull/5584)) y respuesta HTTP vacía lanza `HttpRequestError` en vez de resolver `undefined` ([#5578](https://github.com/wevm/viem/pull/5578)). El pin **2.57.16** no cambia y **sigue expuesto al colgón de unsubscribe**: por debajo del fix, `watchContractEvent`/cierre de cliente WS-RPC puede quedarse colgado; la salida de hoy es el drenado de shutdown (ver `resilience-patterns`), no un parche propio.
> - `ioredis` **6.1.0 estable** (2026-11-23): handoffs por notificación de mantenimiento (`maintNotifications`, **desactivado por defecto**), health check de sharded subscribers y fixes de reconexión (los comandos descartados al reconectar **rejectan** en vez de colgarse). El pin `^6.0.0` resuelve a 6.1.0 en el próximo install; sin breaking. Impacto en la saga: ref §19b.
> - Redis upstream **8.12.0** (2026-11-22): expiration por miembro de Set (`SADDEX`/`SEXPIRE`/`STTL`…) y `ZMOVE`/`BZMOVE` ([release](https://github.com/redis/redis/releases/tag/8.12.0)). **No toca la dedup de §6** (la ventana es TTL de toda la clave `saga:processed-events`, no por miembro) ni nada del pattern actual; el desplegado sigue en **8.2.11**.
> - Verificado: 2026-11-24. [viem releases](https://github.com/wevm/viem/releases) · [ioredis v6.1.0](https://github.com/redis/ioredis/releases/tag/v6.1.0) · [Redis 8.12.0](https://github.com/redis/redis/releases/tag/8.12.0)

> **Refresh 2026-11-17 (deep, familia resiliencia/orquestación)** — corrección contra `apps/worker/src/**` y deltas de versión:
>
> - **La única saga con estado es `createDuel+match`** (`apps/worker/src/ws/saga/`). Deposit, withdraw y cancel son **observados** (`events/balance-handlers.ts` vía `events/processor.ts`): sin estado de saga, sin compensación, y **sin balances en Redis** — el ledger de USDC es on-chain.
> - `effect` latest **4.1.7** (2026-11-27, patch-only), pin del worker **4.1.4** (>= piso 4.1.3), sin breaking en las APIs usadas ([CHANGELOG](https://github.com/Effect-TS/effect/blob/main/packages/effect/CHANGELOG.md)). **Piso 4.1.3**: desde ahí `Effect.race`/`raceFirst`/`raceAll` interrumpen al loser y no pierden su resultado si llega tarde ([#10367](https://github.com/Effect-TS/effect/pull/10367)). Desde el pin 4.1.4 (>= piso 4.1.3) `Effect.race`/`timeout` ya liquidan al intento perdedor; `withAbortTimeout` (`concurrency/abort-signal-timeout.ts`) queda como cinturón de defensa para sagas con compensación crítica (el abort explícito garantiza la liberación aunque el loser tarde en parar).
> - `4.1.x` añade los módulos durables `Workflow`, `DurableQueue`, `PersistedQueue` (`deduplicate: "untilExecuted"`, [#10316](https://github.com/Effect-TS/effect/pull/10316)) y `ClusterWorkflowEngine`: **evaluados, no adoptados** (el estado sigue en Redis, ADR-0009).
> - `viem` latest **2.58.0** (2026-11-17; **supersedido por 2.58.4 el 2026-11-21**, arriba), pin **2.57.16**, sin breaking. `2.57.18` añade `signal` a `waitForTransactionReceipt` ([#5443](https://github.com/wevm/viem/pull/5443)) — **por encima del pin, no disponible hoy**. `2.58.0` acota las caches de `prepareTransactionRequest`, que crecían una entrada por client ([#5543](https://github.com/wevm/viem/pull/5543)).
> - Redis: upstream **8.10.3** (2026-10-26, release de seguridad; **supersedido por 8.12.0 el 2026-11-22**, arriba), desplegado **8.2.11**. `8.10` añade `XREAD`/`XREADGROUP` `MAXCOUNT`/`MAXSIZE` y compact hashes ([release](https://github.com/redis/redis/releases/tag/8.10.0)). `EVAL`/`EVALSHA` **no** están deprecados.
> - `ws`: latest **8.23.0** cierra un DoS de agotamiento de memoria por flood de Ping (`maxPendingAutoPongs`); el pin **8.22.2** está expuesto ([release](https://github.com/websockets/ws/releases/tag/8.23.0)).
> - Verificado: 2026-11-17. `xstate` pin `5.33.4` == latest; `6.0.0-beta.3` **no** se adopta (beta con breaking). Zod 4.6.7 == pin. ioredis **6.1.0** (2026-11-23; `§19b` del ref; el pin `^6.0.0` lo resuelve sin breaking).

# Saga Orchestration — CryptoDuels

## 1. Catálogo de flujos

CryptoDuels tiene **una saga orquestada de notificación** (post-ADR-0036: el worker no firma; la firma `createDuel` vive en `operator/`) y **tres flujos observados** (el usuario o el path de VRF actúan on-chain, el worker solo reacciona).

| Flujo | Tipo | Worker firma | Estado en Redis | Compensación |
|-------|------|-------------|-----------------|--------------|
| Duel create + match | Orquestado | No (post-ADR-0036: notificación; la firma `createDuel` vive en `operator/`) | `cryptoduels:saga:create-duel:{sagaId}` | Sí (`clearDuel` + requeue + notify) |
| Deposit | Observado | No — el usuario hace `approve` + `deposit` | — | N/A |
| Withdraw | Observado | NO — NEVER-PAUSE | — | N/A |
| Cancel duel (VRF stuck) | Observado | NO — NEVER-PAUSE | — | N/A |

`resolveDuel` **no** está dentro de la saga: lo firma el path de VRF (`vrf/`, `duels/duel-operator*.ts`) cuando llega el seed, y `duel-reaper.ts` cubre el duelo que nunca se resolvió.

**Flujos observados no son sagas** en sentido estricto: no hay estado de saga en Redis, no hay compensación. Son handlers post-facto que registran el movimiento y emiten `BalanceChanged` cuando el usuario actúa on-chain.

---

## 2. NEVER-PAUSE Rule (crítica)

> El worker **nunca firma transacciones en nombre del usuario** para withdraw ni cancelDuel. El usuario llama estos métodos directamente on-chain. El worker solo escucha el evento y reacciona.

**Flujos con NEVER-PAUSE:**

| Flujo | Motivo | Qué hace el worker |
|-------|--------|-------------------|
| Withdraw | Usuario llama `withdraw()` on-chain | `handleWithdrawnEvent` → log estructurado → `BalanceChanged` por el bus |
| Cancel duel (stuck VRF) | Usuario llama `cancelDuel()` on-chain | `handleDuelCancelled` (`events/commands/cancelled.ts`) → estado del duelo → `notifyDuelCancelled` |

**Por qué nunca pausar:**
- No hay estado de saga → no hay nada que reanudar
- La acción on-chain ya ocurrió; el worker es un observador puro
- Firmar en nombre del usuario requeriría su clave privada (imposible y no deseable)
- Si el worker cae, al reiniciar no hay saga que recoger para estos flujos; basta con re-sincronizar desde la cadena

**Patrón de implementación para observer flows** (`apps/worker/src/events/balance-handlers.ts`):

```typescript
// Post-fact: los fondos YA se movieron on-chain. Sin estado de saga, sin compensación,
// sin mutación de un balance en Redis (el ledger vive en el Vault).
export function handleWithdrawnEvent(args: WithdrawnArgs, log: Log, deps: BalanceDeps): void {
  const player = args.player.toLowerCase() as `0x${string}`;
  logger.info('event:withdrawn', {
    action: FundAction.withdrawal,
    playerId: player,
    amount: args.amount.toString(),   // base units como string, nunca BigInt por JSON
    txHash: log.transactionHash,
    timestamp: new Date().toISOString(),
  });
  deps.bus?.emit('BalanceChanged', {
    address: player,
    type: 'withdrawal',
    amount: args.amount.toString(),
    txHash: log.transactionHash ?? '',
  });
}
```

La deduplicación **no** vive en el handler: la hace el boundary de eventos (`events/processed-events.ts::ProcessedEvents.claim`, clave `txHash:logIndex:removed`) antes de despachar. Ver §6.

---

## 3. Tablas de compensación por saga

### 3a. Deposit — OBSERVER FLOW (no es una saga)

El depósito lo inicia el usuario desde `apps/web` (`approve` exacta + `deposit`, ver skill `usdc-erc20-approval-flows`). El worker no firma `transferFrom` ni mantiene el balance en Redis:

| Paso | Quién | Efecto en el worker |
|------|-------|---------------------|
| `approve` + `deposit` | Usuario on-chain | Nada |
| `Deposited` event | Cadena | `handleDepositedEvent` → log `event:deposited` (`action: deposit`) + `BalanceChanged` |

No hay compensación posible ni necesaria: los fondos están en el Vault y el evento es prueba de ello. Si la UI muestra un balance viejo, se resincroniza leyendo el contrato; no se "corrige" un contador de Redis porque no existe.

### 3b. Withdraw — OBSERVER FLOW (no hay estado de saga)

El usuario llama `withdraw()` on-chain directamente. El worker escucha `Withdrawn` y reacciona. Ver sección 2.

### 3c. Duel create + match — LA saga (2 pasos reales, post-ADR-0036)

Pasos en `apps/worker/src/ws/saga/create-duel-saga-steps.ts`; el array real es `create-duel-saga.ts:167-170`:

```ts
const steps = [createOnChainInDuelCheckStep(deps), createNotifyCommitStep(deps)];
```

| # | Step | Execute | Compensate |
|---|------|---------|------------|
| 1 | `checkOnChainInDuel` | Pre-flight best-effort: lee `vault.inDuel` de ambos si está cableado (la autoridad final es el revert on-chain del Vault) | — (`canRollback: false`) |
| 2 | `notifyPlayers:match:commit_required` | Notificación best-effort a ambos jugadores con el commit-window (`PENDING_MATCH_TTL_MS`, ADR-0040) | `clearDuelWithRetry` ambos → re-encolar → `duel:cancelled` → wideLog |

Retirados por ADR-0036 (ya no existen en el código): `notifyPlayers:match:pending` (bot-consent-settlement-fix S2 lo eliminó — INV-MonotonicMatchPhase prohíbe pending→searching y `create-duel-saga.property.test.ts:130` verifica 0 emits), `acquireFencingToken` y `onReceiptSuccess` (la firma `createDuel` vive hoy en `operator/`, con nonce queue + RBF — la saga no firma ni materializa receipts).

**Compensation order on failure at step N:** por orden de **dependencia**, no por inverso ciego. Con varios pasos que adquieren recursos, se deshace del último al primero (N−1 → … → 1); con un solo paso transaccional se restaura el estado previo en el orden en que queda consistente. En CryptoDuels la norma es `docs/constitutions/WS-SAGA-CONSTITUTION.md` (INV-Compensation): la saga implementada es notificación best-effort (2 pasos, sin firma on-chain desde ADR-0036) y su compensación es `clear inDuel → re-encolar → notificar → log`, porque invertirla rompería INV-NotifyOrdering. La garantía la pina `create-duel-saga.property.test.ts::INV-Compensation`, no un grep.

**REGLA:** la compensación solo corre si el receipt **no** confirma un duelo vivo (`checkReceiptBeforeCompensate` → `receiptConfirmsNoCompensation`). Si el RPC no responde, **no se compensa**: se escala y la reconciliación resuelve. Compensar por encima de un `createDuel` exitoso dejaría dos potes escrowed para un solo duelo.

El engine soporta `irreversibleBoundaryIndex` (frontera post-`resolveDuel`), pero **hoy ningún step lo declara** y `createDuelSaga` no consume `ctx._pastIrreversibleBoundary`; el handler y sus tests están en `create-duel-saga-irreversible.ts` esperando el primer step post-resolución real.

### 3d. Cancel duel (VRF stuck) — OBSERVER FLOW (no hay estado de saga)

Tras timeout, el usuario llama `cancelDuel()` on-chain. El worker escucha `DuelCancelled` (`handleDuelCancelled`): actualiza el estado del duelo y notifica, **sin** estado de saga. Ver sección 2.

> **Nota:** la saga `createDuel+match` **no** espera VRF ni llama `cancelDuel`: la espera del seed vive en `vrf/vrf-request-machine.ts` y la cancelación de un duelo atascado la decide `duel-reaper.ts` (o el usuario). El `cancelDuel?()` que aparece en `SagaDeps` está declarado y no se invoca en ningún path de la saga.

---

## 4. Orchestrator vs Choreography

CryptoDuels usa **orchestrator** (coordinador central) para el alta del duelo.

| Factor | Orchestration (elegido) | Choreography |
|--------|------------------------|-------------|
| Control flow | Centralizado | Distribuido en event handlers |
| Debuggability | Fácil — un solo lugar | Difícil — trazar cadenas de eventos |
| Timeout handling | Orchestrator controla | Cada servicio gestiona el suyo |
| Crash recovery | Una clave Redis por saga | Estado disperso |
| Mejor para | Orden estricto entre pasos | Desacoplar servicios |

**Por qué orchestrator:** el orden importa (INV-NotifyOrdering: `duel:cancelled` después de las notificaciones de commit) y la compensación necesita ver ambos jugadores a la vez. El worker corre **varias instancias**: lo que coordina entre ellas no es el orquestador sino el lock por duelo (`duels/duel-lock.ts`) y el pub/sub de Redis. El estado persistido de la saga es **auditoría**, no un plan de reanudación automática (§10).

---

## 5. Saga Step Interface

`apps/worker/src/ws/saga/saga-step.ts`:

```typescript
export interface SagaStep<TContext> {
  readonly name: string;
  execute(ctx: TContext): Promise<void>;
  compensate?(ctx: TContext): Promise<void>;   // opcional: no todo se deshace
  readonly canRollback: boolean;
  readonly irreversibleBoundaryIndex?: number; // frontera post-resolveDuel
}
```

Dos motores, mismo interface:

| Engine | Persistencia | Uso |
|--------|--------------|-----|
| `createSagaEngine(steps, ctx)` | ninguna | tests / sin Redis |
| `createRedisSagaEngine(steps, ctx, redis, prefix)` | `HSET` + `EXPIRE 86400` por paso, en un pipeline | producción |

El engine corre hacia adelante y **relanza** el error: la compensación la decide el caller (`createDuelSaga`), no el engine. Un fallo de persistencia se loguea y **nunca** aborta la saga — la auditoría no puede romper el flujo de fondos.

Ambos `execute` y `compensate` deben ser **idempotentes**. Verificar estado on-chain antes de ejecutar (un crash previo puede haber completado el step).

Full implementation: `references/saga-examples.md`

---

## 6. Idempotencia — tres fronteras distintas

No hay un solo mecanismo; confundirlos es cómo se duplica un duelo.

| Frontera | Quién | Clave | Ventana |
|----------|-------|-------|---------|
| Entrega de evento on-chain | `events/processed-events.ts` (Set en proceso) | `txHash:logIndex:removed` | 10 000 entradas, evicción de la mitad más vieja |
| Alta de saga | `create-duel-saga-idempotency.ts::claimProcessed` | evento, o `match:{p1}:{p2}:{game}:{tier}:{n}` con contador monótono, en el Set `saga:processed-events` | `EXPIRE 604800` con jitter, renovado en cada claim |
| Encolado de notificación | `Notifications/outbox.ts` | `ws:processed:{txHash}:{logIndex}` | `SET NX EX 86400` |

**El claim es el `SADD`, no un `SISMEMBER` previo.** Un check-then-act deja que dos callers concurrentes vean "no procesado" y creen **dos** duelos (dos txs del operator, dos potes escrowed) para un solo evento. Redis responde `1` solo a quien insertó el miembro; ese reply es el lock.

```typescript
// create-duel-saga-idempotency.ts — SADD + EXPIRE en un pipeline
const pipeline = redis.pipeline();
pipeline.sadd(PROCESSED_EVENTS_KEY, eventKey);   // 'saga:processed-events'
pipeline.expire(PROCESSED_EVENTS_KEY, withJitter(604_800));
const results = await pipeline.exec();
if (!results?.length) throw new Error('saga:dedup: pipeline returned no reply');
const cmdErr = results.find(([err]) => err)?.[0];
if (cmdErr) throw cmdErr;                          // un error NO es "ya reclamado"
return results[0][1] === 1 ? 'claimed' : 'already-claimed';
```

Sin Redis (o si Redis falla) cae a un Set en memoria de 10 000 claves que evicta la mitad más vieja: ventana rodante, no ledger — la cadena es la autoridad. Un claim hecho con Redis caído **no** está en el Set, por eso el Set en memoria se consulta primero.

**Reglas por step:**
- Compensación: si un evento on-chain ya registró el duelo, receipt-check antes de compensar (hoy la saga no envía tx) (§3c)
- `onReceiptSuccess`: el duelo se materializa por `duelId`; reprocesar es inocuo
- `resolveDuel` (fuera de la saga): `duel-lock.ts` toma el lock por duelo y el contrato revierte un segundo resolve
- Reintento tras crash: el `eventKey` se libera con `removeProcessedSafe` **solo** en el path de fallo de la saga, para que el reintento pueda volver a entrar

Cross-ref: `idempotency-patterns` y `event-driven-architecture` (misma semántica de dedup: la cadena manda, el Set es una ventana).

---

## 7. JSON Logs estructurados (obligatorios para movimientos de fondos)

> Regla AGENTS.md: log JSON estructurado para **toda operación que mueva fondos**: `action`, `playerId`, `amount`, `txHash`, `timestamp`.

```typescript
// events/balance-handlers.ts — el `action` sale del enum, nunca de un string suelto
logger.info('event:deposited', {
  action: FundAction.deposit,          // deposit | withdrawal | duel_creation | fee_collect | operator_tx
  playerId: player,                    // address lowercased
  amount: args.amount.toString(),      // base units USDC como string; BigInt nunca cruza JSON
  txHash: log.transactionHash,
  timestamp: new Date().toISOString(),
});
```

En los paths con tx del operator el log canónico es `wideLogger.operatorTx({ txId, action, nonce, durationMs, success, error })` (una línea por operación). La saga emite además `WideEvent('saga:duel:create')` con `outcome`, `errorCode` y `latencyMs` — esa línea es la que se alerta.

**Steps que DEBEN loguear:**

| Step / path | Log |
|------|------|
| `Deposited` observado | `event:deposited` (`action: deposit`) |
| `Withdrawn` observado | `event:withdrawn` (`action: withdrawal`) |
| `match:commit_required` enviado | `saga:duel:commit_required` (ambos jugadores notificados) |
| `createDuel` confirmado | receipt-check + `saga:duel:receipt_success` |
| Compensación ejecutada | `saga:compensated` + `wideLogger.operatorTx` |
| Compensación fallida | `saga:clearDuel:exhausted` / `saga:compensate:partial_failure` + DLQ |

---

## 8. Outbox — productor `SET NX` + `XADD` (no atómico)

El par **"actualizar estado + enviar WS"** no puede ser transaccional en Redis sin Lua. Lo que hay hoy en `apps/worker/src/Notifications/outbox.ts` es un **productor**:

```
[handler] → SET ws:processed:{txHash}:{logIndex} NX EX 86400   (round-trip 1)
         → XADD ws:outbox * dedupKey=... eventType=... duelId=...   (round-trip 2)
```

- Stream: **`ws:outbox`** (no `outbox:ws`).
- Dedup: la propia clave `ws:processed:` con TTL 24h.
- **Hay un gap real entre el claim y el append**: si el proceso muere entre los dos comandos, el evento queda marcado como entregado y **no** llega al stream. No es atómico y no se debe documentar como si lo fuera. Si el gap importa, la única salida sin cambiar de primitiva es un `EVAL` que haga `SET NX` + `XADD` en una sola llamada (`EVAL`/`EVALSHA` siguen soportados, [release 8.10](https://github.com/redis/redis/releases/tag/8.10.0)).
- **No hay consumidor `XREAD` todavía**: el stream se escribe y nadie lo drena. Hoy la entrega real al cliente la hace `ws/delivery-manager.ts` (ACK por `correlationId`, 5s de timeout, 3 reintentos) y, si no hay ACK, se pierde. No asumir que el outbox entrega.
- Drenar sin comerse la memoria: `XREAD`/`XREADGROUP` con `MAXCOUNT`/`MAXSIZE` (Redis 8.10+) acotan el reply acumulado; el desplegado (8.2.11) todavía no los tiene ([release 8.10.0](https://github.com/redis/redis/releases/tag/8.10.0)).

**Cuándo aplica en CryptoDuels:** eventos críticos del duelo (`DuelCreated`, `DuelResolved`, `DuelCancelled` — los tres tipos que `buildFields` sabe serializar).

**Por qué aguanta miles de concurrentes:** el claim es `SET NX` por evento, así que N instancias del worker no encolan el mismo evento dos veces; y un replay >24h después vuelve a encolar (el TTL acota memoria, no garantiza idempotencia — ver §6 y `event-driven-architecture`).

---

## 9. Timeout Handling

Dos relojes distintos, y ninguno vive ya dentro de la saga (post-ADR-0036):

| Espera | Dónde | Default | Al expirar |
|--------|-------|---------|------------|
| VRF callback | `vrf-request-machine.ts` | `30_000` (`vrfTimeoutMs`) | `callbackTimedOut` → reaper / cancel |
| Operador firma `createDuel` (fuera de la saga, `operator/`) | nonce queue + RBF del operator wallet | `VRF_TIMEOUT_MS=300000` (`config/env-schema.ts`) | El tx se reemplaza por fee (RBF), no compensa la saga |

> **Post-ADR-0036 la saga ya NO firma `createDuel`**: es un flujo de notificación (pre-flight inDuel + `match:commit_required` a ambos jugadores). El paso 4 que antes era `submitCreateDuel` hoy es la notificación; la firma on-chain vive en el operator wallet, con su propia retry/RBF — por eso `VRF_TIMEOUT_MS` ya no aborta ningún controller de la saga.

```typescript
// create-duel-saga-steps.ts (post-ADR-0036) — notificación, no firma on-chain.
// Los pasos son best-effort: un fallo de WS compensa (re-encolar + duel:cancelled).
// withAbortTimeout sigue vivo donde SÍ hay espera de tx: operator/ (createDuel,
// settle) y ws/commands (join-queue, bot-accepted) — no dentro de esta saga.
```

Con el piso 4.1.3 esto importa donde queda espera de tx con race/timeout (hoy: `operator/` y `ws/commands`, no la saga): `Effect.race`/`timeout` liquidan al perdedor desde `4.1.3` ([#10367](https://github.com/Effect-TS/effect/pull/10367)), así que el `withAbortTimeout` es defensa extra para que el intento no siga vivo después de que el caller ya compensó.

| Error type | Acción |
|-----------|--------|
| `CircuitOpenFailure` (breaker abierto, 3 fallos / 30s) | Falla rápido → compensación; no hay tx enviada |
| Timeout del `createDuel` | Receipt-check → si hay duelo vivo, **no** compensar; si no, compensar |
| `TxRevertError` / receipt `failure` | Compensar (no hay nada on-chain que cancelar) |
| Network/RPC timeout | Retry con backoff antes de compensar (transitorio) |
| `NonceTooLow` | Retry desde la nonce queue del operator |

---

## 10. Saga State Persistence (Redis)

**Key real:** `cryptoduels:saga:create-duel:{sagaId}` — prefijo fijo del caller (`createRedisSagaEngine(..., 'cryptoduels:saga:create-duel')`) + `sagaId` que es un **ULID** (`generateUlidBranded()`), no el `duelId` (el duelo aún no existe cuando arranca la saga). El namespace `cryptoduels:` es lo que hace que `SCAN cryptoduels:*` pueda auditar la clave.

**Value (Redis Hash), exactamente 3 campos:**

```
status       running | completed  (el engine solo escribe estos dos; 'compensating'/'failed-needs-manual' existen en el tipo y solo lo segundo se escribe, desde el handler irreversible)
currentStep  0..N (string)
error        mensaje o ''
```

**Lifecycle real:**

| Momento | Escritura |
|---------|-----------|
| Antes de cada step | `HSET` + `EXPIRE 86400`, en un pipeline (un round-trip) |
| Fin exitoso | `HSET status=completed` + `EXPIRE 86400` |
| Fallo | no hay escritura de `compensating`: el último `HSET` deja `status: running` con el `currentStep` que falló |
| Frontera irreversible | `ctx.status = 'failed-needs-manual'` en el handler, que hoy no se invoca (§3c) |

No hay TTL reducido para terminales: **todo** expira en 24h. Un fallo de `HSET` se loguea y la saga **sigue** — la persistencia es auditoría, nunca el camino crítico de fondos.

**Lo que NO hay (y es importante):** no existe un reader que haga `SCAN cryptoduels:saga:*` al arrancar y reanude. Hoy el registro sirve para diagnóstico y para que un humano (o un runbook) sepa dónde quedó. La recuperación real tras reinicio la hacen el `EventProcessor` (reconciliación desde la cadena + checkpoint), `duel-reaper.ts` y `orphan-duel-keeper.ts` — ver skill `duel-state-recovery`. Prometer "resume automático" sin ese reader es la mentira que produce jugadores en `inDuel` sin duelo.

### 10a. Redis 8.10+ — Compact Hashes

> Source: [Redis 8.10.0 release](https://github.com/redis/redis/releases/tag/8.10.0)

Redis 8.10 introduce **compact hashes**: encoding que guarda el nombre de cada field una sola vez para keys que comparten schema, más `HIMPORT` para inserción masiva. La release no publica un porcentaje de ahorro: no lo cifres en un runbook.

> Nota de familia: `redis-patterns` atribuye compact hashes a 8.8. La release de 8.10.0 los lista como cambio mayor **respecto a 8.8**, así que la fuente manda y aquí se datan en 8.10.

**Aplicación a CryptoDuels:** las claves `cryptoduels:saga:create-duel:{sagaId}` comparten schema fijo (`status`, `currentStep`, `error`), y es exactamente el caso que la encoding aprovecha. La encoding la elige **el servidor**; ioredis sigue mandando `HSET`/`HGET` igual y no hay nada que configurar. Con el Redis desplegado (8.2.11) simplemente no aplica todavía.

> La versión anterior de esta skill daba un comando `HINFO` y un `encoding: "quicklist"` para verificarlo: `HINFO` no aparece en las release notes de 8.10 y `quicklist` es la encoding de listas. No hay comando documentado aquí para inspeccionarlo; no lo inventes en un runbook.

### 10b. Versión de Redis: desplegado vs upstream

> Sources: [8.12.0 release](https://github.com/redis/redis/releases/tag/8.12.0) · [8.10.3 release](https://github.com/redis/redis/releases/tag/8.10.3) · [8.10.0 release](https://github.com/redis/redis/releases/tag/8.10.0)

| Dato | Valor |
|------|-------|
| Upstream estable | **8.12.0** (2026-11-22): expiration por miembro de Set (`SADDEX`/`SEXPIRE`/`STTL`…) y `ZMOVE`/`BZMOVE`. No aplica al pattern actual: la dedup de §6 usa TTL de toda la clave, no por miembro |
| Desplegado en este repo | **8.2.11** |
| Consecuencia | sin compact hashes y sin `XREAD MAXCOUNT`/`MAXSIZE` hasta que se suba de versión |

Verificar la versión real (no asumir que el proveedor actualiza solo):

```typescript
const info = await redis.info('server');   // 'redis_version:8.x.y'
```

`EVAL`/`EVALSHA` **no** están deprecados: los scripts Lua siguen siendo el camino soportado para atomicidad multi-clave, y es la vía si el gap del outbox (§8) o un check-then-act nuevo necesitan cerrarse.

### 10c. Effect 4.1.x — lo que sí toca a la saga

> Sources: [CHANGELOG](https://github.com/Effect-TS/effect/blob/main/packages/effect/CHANGELOG.md) · [#10367](https://github.com/Effect-TS/effect/pull/10367) · [#10316](https://github.com/Effect-TS/effect/pull/10316) · [#10142](https://github.com/Effect-TS/effect/pull/10142) · [#10169](https://github.com/Effect-TS/effect/pull/10169)

| Cambio (4.1.x) | Impacto en la saga |
|----------------|--------------------|
| `race`/`raceFirst`/`raceAll`/`raceAllFirst`/`timeoutOption` interrumpen al loser (4.1.3, #10367) | El pin es **4.1.4** (>= piso) → `Effect.race` liquida al loser; el paso conserva el abort explícito como defensa (§9) |
| `CircuitBreaker.execute({ onRejection: "allow" })` (4.1.1, #10142) | No aplica: el breaker de la saga (`infra/effect-circuit-breaker.ts`) es propio, sin capa `CircuitBreaker` de Effect |
| `classify` recibe `{ probe: true }` (4.1.1, #10169) | Tampoco aplica por la misma razón |
| `Workflow`, `DurableQueue`, `PersistedQueue` (`deduplicate: "untilExecuted"`, #10316), `ClusterWorkflowEngine` | **Evaluados, no adoptados**: requerirían mover el estado de saga fuera de Redis (ADR-0009) |

Sin breaking entre 4.0 y 4.1.4 en lo que el worker usa (`Effect.tryPromise`, `Ref`, `Schedule`, `Data.TaggedError`).

---

## 11. DLQ y stuck sagas

La compensación puede fallar. Tratar compensation failures como **ciudadanos de primera clase**.

**Módulo real:** `apps/worker/src/ws/saga/dlq.ts` — `enqueueDLQ(store, sagaId, reason, failedStep, context, irreversible)`, `checkDlqDepth`, `startDlqMonitor`.

**Estado `failed-needs-manual`** (`create-duel-saga-irreversible.ts`):
- Si el fallo ocurre **después** de que los fondos ya están on-chain: NO compensar. Marcar `failed-needs-manual`, emitir el `WideEvent` **antes** de tocar Redis (el monitoreo no puede depender de que Redis esté arriba) y encolar en el DLQ.
- Una compensación errónea de USDC ya pagado produce corrupción contable.

**Dead-letter queue en Redis** (clave `dlq:sagas`, LIST):

```typescript
await enqueueDLQ(store, sagaId, reason, failedStep, {
  player1, player2, gameType, tierId, txHash,
}, /* irreversible */ true);
// LPUSH dlq:sagas '<json {sagaId, failedStep, error, context, timestamp, irreversible}>'
logger.error('saga:dlq:enqueued', { sagaId, failedStep, irreversible });
```

**Monitor (`startDlqMonitor`, cada 60s)** — umbrales reales:

| Profundidad | Nivel |
|-------------|-------|
| `> 0` | `warn` — hay entradas, vigilar crecimiento |
| `> 3` | `error` — revisar |
| `> 10` | `error` (`saga:dlq:critical_depth`) — intervención manual inmediata |

**Regla:** una compensación fallida **no** encola hoy en el DLQ (solo `compensate()` → `saga:compensate:partial_failure` + `CompensationEscalation`); el único productor de `dlq:sagas` es el handler irreversible. Lo que sí corre es el monitor (`startDlqMonitor` en `infra/bootstrap-runtime.ts`, cada 60s). Nunca silenciar un fallo de compensación: o llega al DLQ, o llega a la alerta — idealmente ambos, y ese cableado es deuda abierta.

---

## 12. Compensation Semantics — Business-Aware Undo

> Compensation NO es rollback técnico: es una operación de negocio que ejecuta en un mundo que ya cambió.

| Concepto | Rollback (DB) | Compensation (saga) |
|----------|--------------|---------------------|
| Modelo | Snapshot/undo atómico | Operación nueva con efectos reales |
| Visibilidad intermedia | Otros no ven estado parcial | Otros pueden haber leído estado parcial |
| Reversibilidad | Total | Parcial — el efecto queda en logs/eventos |
| En CryptoDuels | (no aplica off-chain) | off-chain: `clearDuel` + requeue + `duel:cancelled`; on-chain solo lo decide el reaper o el usuario |

**Acciones irreversibles — semantic compensation:**

| Acción irreversible | Semantic compensation |
|--------------------|----------------------|
| USDC ya escrowed / ya pagado al ganador | `failed-needs-manual` + DLQ + alerta ops |
| WS notification enviada | Mensaje correctivo nuevo (el cliente ya vio el anterior) |
| VRF seed ya consumida | Usar la seed determinísticamente; no re-sortear |

---

## 13. Eventual Consistency Window

**Ventana típica en CryptoDuels:**
- Step normal: <500ms entre execute y posible compensate
- `createDuel` atascado: hasta `VRF_TIMEOUT_MS` (300s) + el `addPlayer` del requeue
- Cancel decidido por el usuario: depende de la propagación del evento on-chain al listener

**Mitigaciones:**
1. El protocolo WS manda `correlationId` por mensaje crítico; el cliente ACKea y `ws/delivery-manager.ts` reintenta (5s, 3 intentos) — sin ACK no hay garantía de entrega (§8)
2. La compensación emite `duel:cancelled` con `correlationId` propio, de modo que el cliente correlaciona `match:pending` con su cancelación (INV-NotifyOrdering)
3. El estado final lo manda la cadena: el cliente puede releer `duelId`/status del contrato en vez de confiar en el orden de los mensajes

---

## 14. Durable Execution — Decisión arquitectónica

| Approach | Pros | Contras para CryptoDuels |
|----------|------|--------------------------|
| **Custom + Redis** (elegido) | Sin infra extra, control total, ~1 700 líneas en `ws/saga/` | Recovery manual (sin reader automático), no replay, debug menos visual |
| **Temporal** | Event history, replay automático, retries declarativos, UI inspector | +Temporal Server, +cluster mgmt, coste operacional |
| **Restate** | Más ligero que Temporal | Comunidad más pequeña |
| **Effect `Workflow`/`DurableQueue`/`ClusterWorkflowEngine`** (4.1.x) | Mismo runtime que ya se usa (Effect 4.1.4), sin servidor extra, durable defers nativos ([CHANGELOG](https://github.com/Effect-TS/effect/blob/main/packages/effect/CHANGELOG.md)) | Obliga a mover el alto del duelo a la API de workflows y a un storage persistente (ADR-0009 dice Redis) |

**Decisión CryptoDuels (2026-04, sigue vigente):** custom + Redis, estado por saga con TTL 24h. Razones:
- El flujo es corto (2 pasos de notificación, sin tx desde ADR-0036) y su recuperación real ya la hacen `EventProcessor` + `duel-reaper` + `orphan-duel-keeper`: al replay le sobra superficie
- Los steps on-chain dominan la latencia (~3-5s) — el overhead de un motor durable no se paga
- Equipo pequeño: cada servicio extra es una superficie operacional más

**Trigger para reconsiderar** (en este orden de probabilidad):
- Workflows multi-día (torneos con stakes vencidos) → Temporal o `ClusterWorkflowEngine`
- Necesidad de replay determinista auditable (compliance) → Temporal
- Si se adopta `Workflow` de Effect, migrar el estado de saga **entero**, no en paralelo: dos fuentes de verdad para el mismo duelo es peor que cualquiera de las dos sola.

---

## 15. Anti-Patterns

| Anti-pattern | Problema |
|-------------|---------|
| No compensation definida para un step | Saga no puede hacer rollback — estado parcial en fallo |
| Compensar una acción irreversible automáticamente | USDC ya pagado → corrupción contable |
| Saga sin timeout en esperas async | `createDuel` nunca confirma → paso colgado y jugadores en `inDuel` |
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
| Presentar `SET NX` + `XADD` como atómico | El gap entre los dos round-trips deja el evento marcado y sin encolar (§8) |
| Asumir que el estado de saga se reanuda solo | No hay reader de `cryptoduels:saga:*`; la recuperación es `EventProcessor` + reaper (§10) |
| Confiar en `Effect.race`/`timeout` sin abort explícito en sagas con compensación crítica | El loser se liquida desde 4.1.3, pero el abort explícito garantiza la liberación aunque el loser tarde (§9) |
| Compensar sin mirar el receipt | Un `createDuel` exitoso con la saga en error → compensar crea dos potes escrowed (§3c) |
| Medir la profundidad del DLQ y no mirarla | `dlq:sagas > 0` ya es inconsistencia; `> 10` es intervención manual |

---

## 16. Reference Map

| Skill / Pattern | Relación con Saga |
|----------------|------------------|
| `state-machine-patterns` | Duel status transitions; `vrf-request-machine.ts` para la espera del seed |
| `idempotency-patterns` | Cada step debe ser idempotente; el claim es el `SADD`, no un `SISMEMBER` previo (§6) |
| `operator-wallet-management` | `createDuel` sale por la nonce queue y el path de gas del operator (floor de prioridad 20 gwei, `enforceOperatorGasCaps`); la compensación **no** manda tx (solo `clearDuel` local), así que no consume nonce |
| `concurrency-patterns` | Mutex por jugador en el join de matchmaking y Los steps no adquieren fencing token (el paso de firma vive en `operator/`, que tiene su propia vía de fence); el lock por duelo (`duel-lock.ts`) vive en el path de resolución |
| `resilience-patterns` | Breaker propio (`infra/effect-circuit-breaker.ts`, 3 fallos / 30s) y drain del shutdown; mismo pin `effect 4.1.4` (>= piso 4.1.3) |
| `event-driven-architecture` | Bus tipado; observer flows y el productor del outbox (misma semántica de dedup) |
| `duel-state-recovery` | Reconciliación tras reinicio: checkpoint + `EventProcessor`, no el estado de saga |
| `data-validation-patterns` | Zod en el borde del mensaje WS; `.extend()` para contextos de saga (§17) |
| `redis-patterns` | Streams para el outbox, `SET NX` para claims, sorted sets para colas |

Full code examples: `references/saga-examples.md`

---

## 17. Zod 4.6.7 — lo que aplica a saga schemas

> Sources: [zod.dev API](https://zod.dev/api) · [zod v4.6.7](https://github.com/colinhacks/zod/releases/tag/v4.6.7)

El pin del worker (`^4.6.7`) coincide con la última estable. En `apps/worker/src/ws/saga/**` **no hay ningún `.merge()`** — grep vacío a 2026-11-17 — así que no hay migración pendiente ahí.

**Reglas para schemas de saga nuevos:**

| Necesidad | API |
|-----------|-----|
| Extender un schema base | `.extend({ ...base.shape, extra })` |
| Extender preservando refinements | `.safeExtend(...)` (aparece en la API actual, [zod.dev](https://zod.dev/api)) |
| Campo opcional en el contexto | `z.string().optional()` — no `z.union([z.string(), z.undefined()])` |
| Validar en el borde WS (hot path) | `z.validate()` / `z.compile()`, no `safeParse` por mensaje |

**Regla del repo:** el schema valida en el borde (§7 de `data-validation-patterns`), no dentro de cada step. Un step que revalida su propio contexto está duplicando trabajo en el path de fondos.

---

## Material de referencia

El contenido de profundidad vive en `references/`:

| Archivo | Contenido |
|---------|-----------|
| `references/saga-examples.md` | Ejemplos copiados del código real (engine, persistencia, dedup, compensación, outbox, DLQ) y lista de lo que NO existe |
| `references/18-viem-2-56-x-patches-defensivos-critic.md` | Patches defensivos de viem que tocan decode de eventos y nonces |
| `references/rules.yaml` | Reglas machine-checkable (las consume `verify-skills`) |
