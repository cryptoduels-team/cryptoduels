# saga-orchestration — ejemplos reales

> Reescrito 2026-11-17. La versión anterior mostraba un orquestador, unos steps
> (`lock-players`, `wait-vrf`, `resolve-duel`) y un `saga-recovery.ts` que **no
> existen** en el repo. Todo lo de abajo está copiado de `apps/worker/src/ws/saga/`
> (nombres y firmas reales); si el código cambia, esta página es la que se corrige.

## 0. Lo que NO existe (y no debes documentar como si existiera)

| Idea habitual | Realidad en el repo |
|---|---|
| `apps/worker/src/duels/saga/*` | La saga vive en `apps/worker/src/ws/saga/` |
| Step `waitVrf` / `resolveDuel` dentro de la saga | La espera del seed está en `vrf/vrf-request-machine.ts`; el resolve lo firma el path de VRF |
| Step `lockPlayers` / `unlockPlayers` | El mutex por jugador vive en el join de matchmaking; la saga solo adquiere un `FencingToken` |
| Step de balance en Redis | No hay balances en Redis: el ledger es on-chain |
| `saga-recovery.ts` que escanea y reanuda | No hay reader de `cryptoduels:saga:*` |
| Compensación que firma `cancelDuel` | `compensate` no manda ninguna tx |

## 1. Arrancar la saga (real)

```typescript
// apps/worker/src/ws/saga/create-duel-saga.ts (resumido)
const steps: SagaStep<DuelSagaContext>[] = [
  createNotifyPendingStep(deps),
  createOnChainInDuelCheckStep(deps),
  createFencingTokenStep(deps),
  createSubmitDuelStep(deps),
  createOnReceiptSuccessStep(deps),
];

const sagaId = generateUlidBranded(); // el duelo aún no existe: la clave es el ULID

const engine = deps.redis
  ? createRedisSagaEngine<DuelSagaContext>(steps, ctx, deps.redis, 'cryptoduels:saga:create-duel')
  : createSagaEngine<DuelSagaContext>(steps, ctx); // tests / sin Redis
```

El engine corre los pasos en orden y **relanza** el error del que falló; no compensa solo.

## 2. Persistencia por paso (real)

```typescript
// apps/worker/src/ws/saga/saga-step.ts — createRedisSagaEngine
const key = `${prefix}:${ctx.sagaId}`;   // cryptoduels:saga:create-duel:01J...
await redis
  .pipeline()
  .hset(key, {
    status: ctx.status,
    currentStep: String(ctx.currentStep),
    error: ctx.error ?? '',
  })
  .expire(key, 86_400)   // todo expira en 24h, también los estados terminales
  .exec();
// un fallo de persistencia se loguea ('saga:persist_failed') y la saga CONTINÚA
```

## 3. Gate de idempotencia (real)

```typescript
// apps/worker/src/ws/saga/create-duel-saga-idempotency.ts
export const PROCESSED_EVENTS_KEY = 'saga:processed-events';

const pipeline = redis.pipeline();
pipeline.sadd(PROCESSED_EVENTS_KEY, eventKey);
pipeline.expire(PROCESSED_EVENTS_KEY, withJitter(604_800));
const results = await pipeline.exec();
if (!results?.length) throw new Error('saga:dedup: pipeline returned no reply');
const cmdErr = results.find(([err]) => err)?.[0];
if (cmdErr) throw cmdErr;                    // un error NO es un duplicado
return results[0][1] === 1 ? 'claimed' : 'already-claimed';
```

Sin Redis cae a un `Set` en memoria (10 000 claves, evicta la mitad más vieja).
El `eventKey` se libera con `removeProcessedSafe` **solo** en el path de fallo,
para que el reintento pueda volver a entrar.

## 4. Compensación (real, sin tx)

```typescript
// apps/worker/src/ws/saga/create-duel-compensate.ts — compensate()
// 1. clearDuelWithRetry(p1) + clearDuelWithRetry(p2)   // 3 intentos, backoff con jitter
// 2. matchmaking.addPlayer(p1, tierId, gameType) + addPlayer(p2) + onRequeuedTimeout
// 3. onCompensationRequeue(tierId, gameType)          // despierta el bot scheduler
// 4. sessions.notifyPlayers([p1, p2], { type: 'duel:cancelled', correlationId, ... })
// 5. wideLogger.operatorTx({ action: 'createDuel', success: false, ... })
// errores parciales -> logger.error('saga:compensate:partial_failure') + CompensationEscalation
```

Guard previo, obligatorio:

```typescript
// receiptConfirmsNoCompensation → checkReceiptBeforeCompensate
//   receipt success     -> NO compensar (el duelo está vivo; EventProcessor manda)
//   receipt failure     -> compensar (no hay nada on-chain que cancelar)
//   RPC inalcanzable    -> NO compensar, escalar, reconciliar después
```

## 5. Outbox (real, no atómico)

```typescript
// apps/worker/src/Notifications/outbox.ts
const claimed = await redis.set(
  `ws:processed:${txHash}:${logIndex}`, '1', 'EX', 86_400, 'NX',
);
if (!claimed) return { enqueued: false, dedupKey };

await redis.xadd('ws:outbox', '*', fields);   // segundo round-trip: hay gap real
```

Sin consumidor `XREAD` todavía. La entrega al cliente la hace
`ws/delivery-manager.ts` (ACK por `correlationId`, 5s, 3 intentos).

## 6. DLQ (real)

```typescript
// apps/worker/src/ws/saga/dlq.ts
export const DLQ_KEY = 'dlq:sagas';
await store.lpush(DLQ_KEY, JSON.stringify(entry));
logger.error('saga:dlq:enqueued', { sagaId, failedStep, irreversible: true });
// startDlqMonitor(store): cada 60s, >0 warn, >3 error, >10 critical_depth
```

## 7. Frontera irreversible (real, esperando su primer paso)

```typescript
// apps/worker/src/ws/saga/create-duel-saga-irreversible.ts
// Hoy NINGÚN step declara irreversibleBoundaryIndex, así que este handler no se
// invoca desde createDuelSaga. Se activa cuando la saga gane un paso posterior a
// resolveDuel (hoy el resolve vive fuera). Semántica: no compensar, marcar
// failed-needs-manual, emitir WideEvent ANTES de tocar Redis, encolar en DLQ.
```
