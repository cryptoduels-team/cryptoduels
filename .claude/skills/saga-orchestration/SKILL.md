---
name: saga-orchestration
description: >-
  Saga orchestration pattern for CryptoDuels multi-step flows.
  Covers the implemented createDuelSaga (match→tx→notify with compensation),
  circuit breaker integration, CompensationEscalation domain event,
  clearDuelWithRetry with linear backoff, idempotency by eventKey (txHash:logIndex),
  JSON structured logs for fund-moving steps, outbox pattern for Redis+WS delivery,
  DLQ/stuck-saga handling, saga state persistence design, and durable execution decision.
  Triggers on saga, orchestration, compensation, rollback, multi-step, distributed
  transaction, duel flow, timeout, recovery, step, deposit, withdraw.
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

> Verificado: 2026-05-29. Skill actualizada con realidad del codebase: saga implementada es `createDuelSaga` (flat function, no step-array), circuit breaker integrado en la saga, `CompensationEscalation` como domain event, `clearDuelWithRetry` con backoff lineal. node-sagas desaconsejado (inactivo). Temporal 25K npm downloads/sem, Restate 3K. Circuit Breaker + Saga confirmado en AWS re:Invent 2025. Añadidos 2026-05-29: distinción deduplication key vs. idempotency key, saga pivot point como nombre formal del `failed-needs-manual`, saga audit log como patrón propio, whiteboard heuristic para elegir orchestration.

# Saga Orchestration — CryptoDuels

## 1. Catálogo de flujos — Implementado vs. Diseño

CryptoDuels tiene flujos **implementados** y flujos **planificados** (diseño, sin código aún).

| Flujo | Tipo | Estado | Worker firma | Compensación |
|-------|------|--------|-------------|-------------|
| Duel create + match | Orquestado | **Implementado** (`ws/saga/create-duel-saga.ts`) | Sí (`createDuel`) | Sí (`clearDuel` + requeue) |
| Deposit | Orquestado | **Diseño** | Sí (`transferFrom`) | Sí (pasos previos) |
| Withdraw | Observado | **Diseño** | NO — NEVER-PAUSE | N/A |
| Cancel duel (VRF stuck) | Observado | **Diseño** | NO — NEVER-PAUSE | N/A |

> **Regla crítica**: no mezclar el código existente con el diseño aspiracional. La saga de `createDuel` es una función plana (`createDuelSaga`), no la clase `SagaOrchestrator<TContext>` que aparece en `references/saga-examples.md`. Esa clase es diseño de referencia para sagas futuras (Deposit, etc.), NO código en producción.

**Flujos observados (Withdraw, Cancel) no son sagas** en sentido estricto: no hay estado de saga en Redis, no hay compensación. Son event listeners que ajustan estado off-chain cuando el usuario actúa on-chain.

---

## 2. NEVER-PAUSE Rule (crítica — flujos observados)

> El worker **nunca firma transacciones en nombre del usuario** para withdraw ni cancelDuel. El usuario llama estos métodos directamente on-chain. El worker solo escucha el evento y actualiza estado.

**Por qué nunca pausar:**
- No hay estado de saga → no hay nada que reanudar
- La acción on-chain ya ocurrió; el worker es un observador puro
- Intentar firmar en nombre del usuario requeriría su clave privada (imposible y no deseable)
- Si el worker cae, al reiniciar basta con re-sincronizar balances desde el contrato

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

## 3. Saga implementada: createDuelSaga

**Archivo:** `apps/worker/src/ws/saga/create-duel-saga.ts`

La saga implementa el flujo match→createDuel→notify con compensación total:

| # | Step | Execute | Compensate |
|---|------|---------|------------|
| 1 | `notifyPending` | WS push `match:pending` a ambos jugadores (best-effort) | — (best-effort, sin compensación) |
| 2 | `createDuel` | Operator firma `createDuel` on-chain vía `duelCircuitBreaker.execute(...)` | `clearDuel` × 2 + requeue + `duel:cancelled` WS |
| — | Timeout | `sagaTimeoutMs` (default 45s) con `Promise.race` | Igual que failure: compensación completa |

**Compensation en detalle** (si `createDuel` falla o timeout):
1. `clearDuelWithRetry` para player1 y player2 (3 reintentos, backoff lineal 100ms)
2. Si reintentos exhaustos → emite `CompensationEscalation` en `TypedEventBus`
3. `addPlayer` para reencolar ambos jugadores
4. Si alguno se reencola → dispara `onCompensationRequeue?.(tierId, gameType)`
5. WS push `duel:cancelled` con `correlationId` a ambos jugadores
6. `wideLogger.operatorTx` para audit trail

---

## 4. Circuit Breaker — integrado en la saga

**Archivo:** `apps/worker/src/infra/circuit-breaker.ts`

La saga `createDuelSaga` envuelve `createDuel` en `duelCircuitBreaker.execute(...)`:

```typescript
// Module-level — compartido por todos los callers (WS + bot)
const duelCircuitBreaker = new CircuitBreaker({
  name: 'createDuel',
  failureThreshold: 3,   // 3 fallos consecutivos → OPEN
  resetTimeoutMs: 30_000, // 30s antes de HALF_OPEN
  halfOpenMax: 1,        // 1 probe call en HALF_OPEN
});
```

**Estados del circuit breaker:**

| Estado | Comportamiento | Transición |
|--------|----------------|-----------|
| `CLOSED` | Normal; cuenta fallos | → `OPEN` si fallos ≥ threshold |
| `OPEN` | Fail-fast: `CircuitOpenError` sin llamar al contrato | → `HALF_OPEN` tras `resetTimeoutMs` |
| `HALF_OPEN` | Permite 1 probe call | → `CLOSED` si probe OK; → `OPEN` si falla |

**Por qué module-level y compartido:** si `createDuel` falla repetidamente, tanto bots como humanos sufren el mismo problema (contrato, RON, RPC). Aislar el breaker por jugador daría falsa sensación de seguridad — el problema es sistémico.

**Circuit Breaker + Saga = patrón validado en AWS re:Invent 2025**: el circuit breaker protege pasos individuales del orchestrador de fallos en cascada, y cuando el circuit abre, la compensación se activa inmediatamente sin reintentar llamadas condenadas al fallo. Ver: [AWS re:Invent 2025 — MAM358](https://dev.to/kazuya_dev/aws-reinvent-2025-circuit-breaker-saga-strangler-fig-patterns-for-transformation-mam358-3867)

---

## 5. CompensationEscalation — Domain Event

**Definido en:** `apps/worker/src/infra/event-bus.ts`

```typescript
CompensationEscalation: {
  player: `0x${string}`;
  error: string;
  step: string; // e.g. 'clearDuel'
}
```

Se emite cuando `clearDuelWithRetry` agota sus reintentos. El bus captura la excepción interna para que el emit nunca propague el error y aborte la compensación del segundo jugador (defensa en profundidad).

**Monitorización obligatoria:** suscribirse a `CompensationEscalation` en producción y alertar vía Sentry. Un jugador con `clearDuel` exhausto queda `inDuel=true` indefinidamente — fondo de hecho bloqueado.

---

## 6. clearDuelWithRetry — Backoff lineal

```typescript
// En create-duel-saga.ts
export async function clearDuelWithRetry(
  address: `0x${string}`,
  matchmaking: IMatchmakingQueue,
  bus: TypedEventBus | ... | undefined,
  maxRetries = 3,
): Promise<boolean>
```

- **Delay entre reintentos:** `100ms × attempt` (100ms, 200ms, ...) — backoff lineal (no exponencial)
- **Retorna `false`** si todos los reintentos fallan (no lanza)
- **Emite `CompensationEscalation`** al agotar reintentos
- **El emit está en try/catch:** un bus que lanza no aborta la compensación del segundo jugador

---

## 7. Tablas de compensación — diseño de flujos futuros

### 7a. Saga Deposit (diseño)

| # | Step | Execute | Compensate |
|---|------|---------|------------|
| 1 | `approveCheck` | Verificar allowance USDC suficiente | — (solo lectura) |
| 2 | `transferFrom` | Operator llama `transferFrom` on-chain | Operator llama `transfer` devolviendo USDC al jugador |
| 3 | `waitDeposited` | Escuchar `Deposited` event on-chain | Si timeout: verificar balance en contrato; alertar si drifted |
| 4 | `updateBalance` | Incrementar balance Redis del jugador | Revertir incremento Redis |
| 5 | `notifyClient` | WS push `deposit:confirmed` | — (best-effort, sin compensación) |

### 7b. Cancel duel (VRF stuck) — Observer Flow (diseño)

Tras timeout, el usuario llama `cancelDuel()` on-chain. El worker escucha `DuelCancelled` event y ajusta Redis. Ver sección 2.

**Compensation order on failure at step N:** N−1 → N−2 → … → 1 (reverse). Siempre.

---

## 8. Orchestrator vs Choreography

CryptoDuels usa **orchestrator** (coordinador central).

| Factor | Orchestration (elegido) | Choreography |
|--------|------------------------|-------------|
| Control flow | Centralizado | Distribuido en event handlers |
| Debuggability | Fácil — un solo lugar | Difícil — trazar cadenas de eventos |
| Timeout handling | Orchestrator controla | Cada servicio gestiona el suyo |
| Crash recovery | Un Redis store a escanear | Estado disperso |
| Mejor para | Single-process, orden estricto | Microservicios, high throughput |

**Por qué orchestrator:** worker single-process, orden estricto (VRF after on-chain create), un único store Redis en arranque.

**Heurística rápida (2026):** si no puedes dibujar toda la saga en una pizarra en menos de un minuto, usa orchestration — la complejidad del flujo ya justifica un coordinador central.

---

## 9. Saga Step Interface — para futuros flujos

```typescript
interface SagaStep<TContext> {
  name: string;
  execute(ctx: TContext): Promise<void>;
  compensate(ctx: TContext): Promise<void>;
}
```

Ambos `execute` y `compensate` deben ser **idempotentes**. Verificar estado on-chain antes de ejecutar (un crash previo puede haber completado el step).

Full implementation (aspiracional): `references/saga-examples.md`

---

## 10. Idempotencia por eventKey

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

**Distinción importante (2026):**
- **Deduplication key** (`eventKey` Redis SISMEMBER): detecta que la unidad de trabajo ya se ejecutó → la **salta por completo**. Previene la ejecución.
- **Idempotency key** (`sagaId`, `duelId` en on-chain check): permite que el step corra dos veces pero garantiza que el efecto final sea el mismo. Previene el efecto doble.

En CryptoDuels: los observer flows usan deduplication key (SISMEMBER). Los steps de saga usan idempotency key (query on-chain antes de firmar tx).

Cross-ref: `idempotency-patterns` para checklist completo y estrategias de deduplicación.

---

## 11. Saga Audit Log + JSON Logs estructurados

> **Saga Audit Log (patrón 2026):** además del structured log de fondos, registrar el ciclo de vida de la saga como trail separado: "Saga started", "Step N completed", "Step N failed — compensating". Facilita debugging post-mortem sin tener que reconstruir el orden de los logs de fondos.

> Regla CLAUDE.md: log JSON estructurado para **toda operación que mueva fondos**: `action`, `playerId`, `amount`, `txHash`, `timestamp`.

```typescript
function structuredLog(entry: {
  action: string;       // 'deposit_transfer' | 'duel_created' | 'duel_resolved' | ...
  playerId: string;
  amount: string;       // USDC base units (string, no BigInt — seguro para JSON)
  txHash: string;
  timestamp: string;    // ISO 8601
  sagaId?: string;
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
| Compensación agotada (`CompensationEscalation`) | `saga_compensation_escalated` |

---

## 12. Outbox pattern — Redis balance + WS notify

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

Garantiza que un crash entre "balance updated" y "WS sent" no deja al cliente sin notificación.

**Outbox vs Saga (elección):** outbox resuelve el problema "escribir a DB + notificar" dentro de un solo servicio. Saga resuelve la coordinación entre pasos que tienen efectos externos distintos (on-chain, Redis, WS). Son complementarios: en CryptoDuels el outbox opera *dentro* de un step de saga.

---

## 13. Timeout Handling

**Saga createDuelSaga:** `sagaTimeoutMs` (default 45s, configurable vía `deps.config?.sagaTimeoutMs`).

```typescript
// Inside createDuelSaga
const SAGA_TIMEOUT_MS = deps.config?.sagaTimeoutMs ?? 45_000;
await Promise.race([
  duelCircuitBreaker.execute(() => deps.duelCreator.createDuel(...)),
  new Promise<void>((_, reject) =>
    setTimeout(() => reject(new Error(`Saga timeout: ...`)), SAGA_TIMEOUT_MS)
  ),
]);
```

**Timeout VRF (diseño, flujos futuros):** 120s para `waitVRF` step.

| Error type | Acción |
|-----------|--------|
| Saga timeout (45s) | Compensar: clearDuel + requeue + notify |
| `CircuitOpenError` | Compensar (mismo path que failure) |
| `TxRevertError` | Compensar (step falló) |
| Network/RPC timeout | Retry con backoff (transitorio) — antes de compensar |
| `NonceTooLow` | Retry con nonce bumped |

---

## 14. Saga State Persistence (Redis) — diseño para flujos futuros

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

---

## 15. DLQ y stuck sagas

La compensación puede fallar. Tratar compensation failures como **ciudadanos de primera clase**.

**Saga Pivot Point (patrón formal — 2026):**
El "pivot point" es el paso a partir del cual la saga ya NO puede compensar automáticamente. Las transacciones antes del pivot son reversibles (T1, T2...). Las posteriores al pivot son **retriable transactions** — se reintentan hacia adelante, no se compensan hacia atrás. En CryptoDuels: `resolveDuel` (USDC pagado al ganador) es el pivot point.

**Estado `failed-needs-manual`:**
- Si la operación movió USDC al ganador (post-`resolveDuel`, cruzado el pivot point) y falla algo posterior: NO compensar automáticamente. Marcar `status: failed-needs-manual` y emitir alerta.
- Una compensación errónea de USDC ya pagado produce corrupción contable.

**Dead-letter queue en Redis:**

```typescript
await redis.lpush('dlq:sagas', JSON.stringify({
  sagaId, failedStep: step.name, error: err.message, context,
  timestamp: new Date().toISOString(),
}));
```

**Monitorizar `dlq:sagas`:** profundidad > 0 = inconsistencia acumulándose. Alertar en Sentry.

**Regla:** compensación fallida → DLQ + alerta + `status: failed-needs-manual`. Nunca silenciar.

---

## 16. Compensation Semantics — Business-Aware Undo

> On-chain irreversibility: una tx confirmada no puede revertirse. La compensación es la ÚNICA vía de corrección lógica en blockchain (Microsoft Learn, AWS Prescriptive Guidance, 2025).

| Concepto | Rollback (DB) | Compensation (saga) |
|----------|--------------|---------------------|
| Modelo | Snapshot/undo atómico | Operación de negocio nueva con efectos reales |
| Visibilidad intermedia | Otros no ven estado parcial | Otros pueden haber leído estado parcial |
| Reversibilidad | Total | Parcial — el efecto queda en logs/eventos |
| En CryptoDuels | (no aplica off-chain) | `cancelDuel` tx + `EscrowReturned` event on-chain |

**Acciones irreversibles — semantic compensation:**

| Acción irreversible | Semantic compensation |
|--------------------|----------------------|
| USDC ya transferido al ganador | `failed-needs-manual` + alerta ops |
| WS notification enviada | Enviar mensaje correctivo nuevo (con `correlationId`) |
| Subgraph entity ya indexada | Emitir evento de corrección |
| VRF seed ya consumida | Usar seed determinísticamente |

---

## 17. Eventual Consistency Window

**Ventana típica en CryptoDuels:**
- Step normal: <500ms entre execute y posible compensate
- Saga timeout path: hasta 45s + tiempo `clearDuel` (Redis)
- VRF timeout path (diseño): hasta 120s + tiempo `cancelDuel` tx (~3-5s en Ronin)

**Mitigaciones:**
1. Frontend usa `useWatchEvent` para `DuelCancelled` — invalida cache automáticamente
2. WS protocol incluye `correlationId` por saga — clientes correlacionan `duel:created` con `duel:cancelled`
3. Subgraph emite `DuelLifecycle` agregado que indexa estado final, no intermedios

---

## 18. Durable Execution — Decisión arquitectónica

> Verificado: 2026-05-22. Temporal: ~25K npm downloads/semana, battle-tested. Restate: ~3K downloads, creciendo pero observabilidad más primitiva en 2026.

| Approach | Pros | Contras para CryptoDuels |
|----------|------|--------------------------|
| **Custom + Redis** (elegido) | Sin infra extra, control total, ~300 líneas | Recovery manual, no replay, debug menos visual |
| **Temporal** | Event history, replay automático, retries declarativos, UI inspector, 25K npm/sem | +Temporal Server, +cluster mgmt, infra adicional |
| **Restate** | Más ligero que Temporal, single binary, journaled execution | Observabilidad más primitiva (2026), comunidad 8× menor |

**Decisión CryptoDuels (2026-04):** custom + Redis. Razones:
- Worker single-process (no coordinación distribuida)
- Volumen (~100s sagas/día Saigon) cabe en Redis
- Steps on-chain dominan latencia (~3-5s) — overhead Temporal no justificado
- Equipo 1 dev — Temporal añade superficie operacional significativa

**Trigger para reconsiderar Temporal:**
- Workflows multi-día (torneos con stakes vencidos)
- Múltiples workers con coordinación (post-MVP)
- Compliance exige event history queryable

**Librerías Node.js para saga (NO recomendadas):**
- `node-saga` / `node-sagas` — sin mantenimiento activo, sin track record en producción. No usar.
- `redux-saga` — diseñado para Redux frontend, no para Node.js backend con on-chain state.
- Implementación manual es la elección correcta para este dominio.

---

## 19. Anti-Patterns

| Anti-pattern | Problema |
|-------------|---------|
| No compensation definida para un step | Saga no puede hacer rollback — estado parcial en fallo |
| Compensar una acción irreversible automáticamente | USDC ya pagado → corrupción contable |
| Saga sin timeout en esperas async | createDuel/VRF nunca llega → saga colgada, fondos bloqueados |
| Sin state persistence | Worker crash → sagas in-flight perdidas, fondos bloqueados on-chain |
| Compensar en orden incorrecto | Step 2 comp depende de que step 1 esté intacto |
| Compensation que falla silenciosamente | Fondos atascados, sin alerta |
| Sin idempotency checks | Retry tras crash crea duelos duplicados on-chain |
| Compartir saga state entre runs concurrentes | Dos sagas para el mismo jugador se solapan |
| Sin correlation ID / sagaId | No se puede trazar flujo multi-step en logs |
| Usar saga para flujos síncronos cortos | Overhead no justificado para operaciones sub-segundo |
| Sin circuit breaker en llamadas on-chain | 3 fallos seguidos → se sigue intentando sin pausa → RPC throttle |
| God orchestrator (lógica de dominio adentro) | Cualquier cambio de regla rompe la saga |
| Tratar compensation como DB rollback | Olvidar eventos ya emitidos / lecturas externas inconsistentes |
| DLQ ignorada | `dlq:sagas` depth > 0 = inconsistencia acumulándose silenciosamente |
| Observer flows implementados como sagas | Withdraw/Cancel son NEVER-PAUSE; añadir saga state es un error de diseño |
| Bus emit sin try/catch en compensation | Un error de bus aborta la compensación del segundo jugador |

---

## 20. Reference Map

| Skill / Pattern | Relación con Saga |
|----------------|------------------|
| `state-machine-patterns` | Duel status transitions mapean a saga steps |
| `idempotency-patterns` | Cada step debe ser idempotente; eventKey protocol |
| `operator-wallet-management` | createDuel y cancelDuel usan operator tx pipeline |
| `concurrency-patterns` | Player mutex (lockPlayers step en diseño) |
| `resilience-patterns` | Retry con backoff para errores transitorios antes de compensar |
| `event-driven-architecture` | `TypedEventBus` / `CompensationEscalation` domain event |

Full code examples (aspiracional para saga con step-array): `references/saga-examples.md`
