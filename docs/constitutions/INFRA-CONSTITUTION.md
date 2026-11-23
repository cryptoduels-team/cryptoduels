# INFRA Constitution

> Spec ejecutable de los 6 SUTs transversales del worker — `PlayerMutex`, `CircuitBreaker`, `withEffectRetry`, `effect-rpc-layer`, `effect-listener-resilience`, `effect-operator-resilience`.
> Currency: verified 2026-10-05. cb-state-machine.ts corrected from shared module to apps/worker/src/infra/cb-state-machine.ts. Import structure verified via grep. (invariant property tests added for retry, listener and operator).
> Patrón P3.X (REWRITE-espejo de WS-SERVER): 11 INV-X distribuidos sobre 6 SUTs (5 con INV-X, 1 sin) en una constitución.
> Fila P3 del TDD-ROADMAP — resiliencia y observabilidad transversales.

## §1 Invariantes formales — 11 INV-X distribuidos

| ID | SUT | Invariante | Por qué importa |
|----|-----|------------|-----------------|
| INV-MutexNXSemantics | PlayerMutex | Toda llamada a `acquire(addr)` invoca `redis.set` con flags `'NX'` + `'PX'` + `ttlMs` configurado, key `lock:player:{addr}` y token UUIDv4 generado vía `randomUUID()` (`node:crypto`) | Sin NX, dos workers podrían sobreescribir el lock; sin PX/TTL, un crash deja el lock eterno |
| INV-MutexNullOnNonOK | PlayerMutex | Cualquier respuesta `≠ 'OK'` de `redis.set` (`null`, `undefined`, `false`, otro string) → `acquire` retorna `null` y NO invoca `redis.eval` | Si una respuesta ambigua se interpretara como éxito, el lock sería ilusorio |
| INV-MutexTokenIsolation | PlayerMutex | El token pasado a `redis.eval` durante `release()` es exactamente el generado en el `acquire` correspondiente (no un valor regenerado, no un valor de otro acquire) | Compare-and-delete depende de eso. Un refactor que use `randomUUID()` dentro de `release()` rompe la propiedad: el caso dominante es que `release()` se vuelve un no-op silencioso (lock leak hasta que TTL expira); en el caso patológico de colisión de UUIDs, DEL ejecuta sobre el lock de otro caller |
| INV-CircuitClosedThresholdBound | CircuitBreaker (effect-circuit-breaker.ts) | Para `threshold = K` (random ∈ [1, 10]), tras `K-1` fallos consecutivos el estado sigue `'closed'`; en el K-ésimo fallo transiciona a `'open'` exactamente | Off-by-one en threshold → breaker se abre antes (UX rota) o después (cascadas no contenidas) |
| INV-CircuitOpenFailFast | CircuitBreaker (effect-circuit-breaker.ts) | En estado `'open'` (con `nextAttemptAt > now`), `run()` NUNCA invoca el Effect envuelto y siempre falla con `CircuitOpenFailure` | Esta es la razón de existir del breaker: cortar la ola de calls a un dependency caído. Si el Effect se ejecuta una sola vez en OPEN, el contrato se rompe |
| INV-CircuitHalfOpenProbeOutcome | CircuitBreaker (effect-circuit-breaker.ts) | En estado `'half-open'`, una probe exitosa transiciona a `'closed'` y resetea `failureCount = 0`; una probe fallida transiciona de vuelta a `'open'`. La atomicidad del `Ref.modify` en HALF_OPEN garantiza que dos fibras no excedan `halfOpenMax` probes concurrentes | El probe es el único momento donde se decide la salud del dependency; la atomicidad del Ref.modify previene races donde dos probes superen el límite y se bombardee el dependency en recuperación |
| INV-RetryBoundedAttempts | withEffectRetry (effect-retry.ts) | Para `maxRetries = K` (random ∈ [1, 10]) y un Effect que siempre falla (retryable), el Effect se ejecuta exactamente `K+1` veces (1 inicial + K reintentos) antes de propagar `RetryExhaustedError` | Sin esta cota, un fault transitorio infinito tumba el worker; con cota fuera-de-uno, el SLO se rompe en silencio |
| INV-ListenerCheckpointMonotonic | makeCheckpointRef + advanceCheckpointAtomic (effect-listener-resilience.ts) | `advanceCheckpointAtomic` nunca retrocede el checkpoint: para cualquier secuencia de block numbers, el valor final es el máximo acumulado y el checkpoint nunca disminuye entre llamadas | Monotonía del checkpoint para manejar reorgs correctamente; un retroceso causa re-procesamiento duplicado |
| INV-ListenerEventKeyDedup | deduplicateEvent + eventKey (effect-listener-resilience.ts) | `deduplicateEvent` + `eventKey` deduplican exactamente los pares repetidos (txHash, logIndex) y nunca rechazan pares distintos | Sin dedup, eventos se procesan dos veces (doble pago); con dedup agresivo, se pierden eventos nuevos |
| INV-OperatorGasCapsBounded | enforceOperatorGasCaps (effect-operator-resilience.ts) | `enforceOperatorGasCaps` clampa cualquier gas input dentro de los límites: `maxFeePerGas ≤ GAS_FEE_CAP` y `maxPriorityFeePerGas ∈ [GAS_FLOOR_PRIORITY_FEE, GAS_FEE_CAP]` | Sin clamping, un cliente podría enviar gas params arbitrariamente altos (DoS) o bajos (tx no incluida) |
| INV-OperatorErrorClassificationStable | isDeterministicRevert + isTransientOperatorError (effect-operator-resilience.ts) | Ambas funciones son estables por input (llamar dos veces da la misma respuesta) y mutuamente excluyentes (nunca ambas `true` para el mismo input) | Inestabilidad causaría reintentos erróneos o pérdida de reverts; solapamiento causaría clasificación dual y error typed wrong |

## §2 SUT 1 — PlayerMutex

`apps/worker/src/infra/player-mutex.ts` (91 LoC). Lock per-address Redis-backed para evitar race conditions multi-instancia.

**Responsabilidades**:
- Adquirir lock atómico vía `SET key value NX PX ttlMs` (single round-trip).
- Liberar sólo si el caller sigue siendo dueño (compare-and-delete vía Lua).
- TTL fallback: si el worker crashea, el lock expira solo.

**Dependencias**:
- `Redis` (ioredis) — single instance (no Redlock); CryptoDuels usa Railway con un solo Redis.
- `randomUUID` (`node:crypto`) — token único por acquire.
- `logger` (sólo `debug` y `error`).

**No-responsabilidades**:
- Locks distribuidos en cluster (upgrade a Redlock si pasamos a Redis Sentinel/Cluster).
- Fairness/cola FIFO de callers en contención (los callers reciben `null` y deciden retry/error).

**Implementación verificada**: `player-mutex.property.test.ts`.

## §3 SUT 2 — CircuitBreaker (Effect-TS)

`apps/worker/src/infra/effect-circuit-breaker.ts`. Circuit breaker basado en Effect-TS — plain functions + `Effect.Ref` (no Layer/Service, ver ADR 0009 F4).

**API pública**:

| Función | Firma | Descripción |
|---------|-------|-------------|
| `makeCircuitBreaker(config)` | `CircuitBreakerConfig → EffectCircuitBreaker` | Crea un nuevo breaker con nombre, threshold, cooldown y halfOpenMax (default 1) |
| `cb.run(effect)` | `Effect<A, E, R> → Effect<A, E \| CircuitOpenFailure, R>` | Ejecuta un Effect a través del breaker. Falla con `CircuitOpenFailure` si OPEN |
| `cb.reset()` | `Effect<void>` | Fuerza el reset a `CLOSED` |
| `cb.state` | `Effect<EffectCircuitState>` | Lee el estado actual (auto-transiciona OPEN → HALF_OPEN si el cooldown expiró) |

**Máquina de estados** (estados en minúsculas):

```
       failure >= threshold
CLOSED ─────────────────► OPEN
  ▲                         │
  │                         │ Date.now() >= nextAttemptAt
  │ probe success           ▼
  └──────────── HALF_OPEN ◄──┘
                  │
                  │ probe fail (o probeCount >= halfOpenMax)
                  ▼
                OPEN
```

Estados: `'closed'` | `'open'` | `'half-open'` (definidos en `EffectCircuitState`).

**Invariantes cubiertas**: INV-CircuitClosedThresholdBound, INV-CircuitOpenFailFast, INV-CircuitHalfOpenProbeOutcome.

**Detalle de la auto-transición**: `autoTransition(s)` comprueba `s.state === 'open' && Date.now() >= s.nextAttemptAt`. Si es true, retorna `'half-open'`. Se llama antes de cada `run()` y en `getState()`.

**Probe counting en HALF_OPEN**: Usa `Ref.modify` (atomic check-and-increment, A13) para garantizar que no más de `halfOpenMax` probes concurrentes se ejecuten. Si `probeCount >= halfOpenMax`, `run()` falla con `CircuitOpenFailure` ("half-open probe limit reached").

**`onSuccess()`**: Si el estado actual es `'half-open'`, transiciona a `'closed'` y resetea `failureCount` y `probeCount`. En cualquier otro estado, solo resetea `failureCount`.

**`onFailure()`**: Primero auto-transiciona (OPEN → HALF_OPEN si corresponde). Si la transición resultó en HALF_OPEN y falla, vuelve a OPEN. Si está en CLOSED, incrementa failureCount; si alcanza threshold, abre el circuito.

**Typed error**: `CircuitOpenFailure extends Data.TaggedError('CircuitOpenFailure')` con campos `name` y `message` (requerido: el saga almacena `err.message` en `ctx.error` y la catch-all solo escalamiento cuando es truthy).

**Dependencias**:
- `Effect.Ref` — state machine mutable atómica.
- `Effect.runSync` — para transiciones de side-effect (log, Ref.update) dentro de callbacks.
- `logger.info` — transiciones (`circuit:transition`).
- `Date.now()` — wall clock, testeable con `vi.useFakeTimers()`.

**No-responsabilidades**:
- Distribuir el estado entre instancias (cada worker tiene su propio breaker).
- Persistencia del estado tras restart (`CLOSED` por defecto al arrancar).

**Implementación verificada**: `effect-circuit-breaker.boundary.test.ts`.

## §4 SUT 3 — withEffectRetry (Effect-TS)

`apps/worker/src/infra/effect-retry.ts`. Retry basado en Effect-TS — plain functions + `Effect.Schedule` (no Layer/Service, ver ADR 0009 F4).

**API pública**:

| Función | Firma | Descripción |
|---------|-------|-------------|
| `withEffectRetry(effect, opts?)` | `Effect<A, unknown> → Effect<A, unknown>` | Ejecuta el Effect con retry exponencial. Fails with `RetryExhaustedError` en agotamiento |

**Opciones** (`EffectRetryOptions`):

| Opción | Default | Descripción |
|--------|---------|-------------|
| `maxRetries` | 3 | Intentos de retry (total: maxRetries+1 invocaciones del effect) |
| `baseDelayMs` | 200 | Delay base para backoff exponencial |
| `maxDelayMs` | 10_000 | Delay máximo (con jitter) |
| `shouldRetry` | `isRetryableError` | Predicate para clasificar errores retryable vs determinísticos |
| `action` | — | Identificador de operación para logging estructurado |

**Backoff con jitter (decorrelated)**:

```typescript
Schedule.exponential(Duration.millis(baseDelayMs))
  .pipe(Schedule.upTo({ times: maxRetries }))
  .pipe(Schedule.modifyDelay(({ duration }) =>
    Effect.succeed(
      Duration.min(
        Duration.millis(Math.round(Duration.toMillis(duration) * (0.5 + Math.random() * 0.5))),
        Duration.millis(maxDelayMs),
      ),
    ),
  ))
```

El jitter usa `random()` en el rango `[0.5, 1.0]` del delay actual — decorrelated jitter estilo AWS.

**Typed error**: `RetryExhaustedError extends Data.TaggedError('RetryExhaustedError')` con campos `attempts`, `lastError` y `message` (requerido: los consumidores loguean `err.message` en catch; sin mensaje se pierde el log de agotamiento).

**Fork/join fake-timer pattern**: `withEffectRetry` usa `Effect.runFork(retryEffect)` + `Fiber.join(fiber)`. Esto es necesario porque las tests usan `vi.useFakeTimers()` y avanzan el tiempo ANTES de `Effect.runPromise()`. Un fork eagerly registra los timers internos del Schedule antes del avance fake, permitiendo que los reintentos disparen correctamente.

**Error classification**: `isRetryableError` de `error-classification.ts` es el único punto de clasificación (G4-3). Errores no retryable (reverts, nonce, auth) pasan sin envolver.

**Log observability**: `effectLogWarn` de `effect-logger.ts` se usa via `Effect.tapError` para loguear cada intento fallido.

**Implementación verificada**: No existe `retry.property.test.ts` dedicado — el retry se prueba en `effect-rpc-layer.test.ts` como pipeline integrado, y en `effect-listener-resilience.test.ts` / `effect-operator-resilience.test.ts` para sus contextos específicos.

## §4 (continuación) — Composición del retry inline en effect-rpc-layer

`effect-rpc-layer.ts` implementa su propio `buildRetrySchedule(maxRetries, baseDelayMs)` inline — el mismo patrón exponencial `Schedule.exponential(...).pipe(Schedule.upTo(...))` que `withEffectRetry`, pero usado por cada `retryRequest()` individual en el pipeline RPC. La diferencia: cada `retryRequest()` tiene su propio contador de intentos (`attemptsRef`) y el CB se dispara tras cualquier fallo no retryable también (vía `catchCause` → `refIncrementFailure`).

No se usa `withEffectRetry()` en el pipeline RPC — se prefirió inline porque el CB y la cota de attempts son parte del pipeline y necesitan acceso compartido al `attemptsRef` para el error `RpcTimeoutError`.

## §5 SUT 4 — effect-rpc-layer (resiliencia RPC)

`apps/worker/src/infra/effect-rpc-layer.ts` — capa de resiliencia RPC para `PublicClient` de viem.

**Responsabilidades**:
- Envolver el método `request()` de `PublicClient` con pipeline de resiliencia: CB → retry → timeout.
- Mantener un CB por `PublicClient` vía `WeakMap<PublicClient, Ref.Ref<CBState>>`.
- Gestionar `AbortSignal` merge: fiber signal + per-call timeout controller + caller's signal.

**API pública**:

| Función | Firma | Descripción |
|---------|-------|-------------|
| `wrapWithResilience(client, opts?)` | `PublicClient, ResilientRpcOptions? → PublicClient` | Envuelve `client.request` con pipeline CB+retry+timeout. Modifica el objeto en-place (viem marca `request` como readonly en tipos). |
| `getCircuitState(client)` | `PublicClient → CircuitState \| 'unknown'` | Lee el estado actual del CB de un cliente (auto-transiciona OPEN→HALF_OPEN si corresponde). |

**Opciones** (`ResilientRpcOptions`) — todas con defaults:

| Opción | Default | Descripción |
|--------|---------|-------------|
| `circuitBreaker.failureThreshold` | 5 | Fallos consecutivos en CLOSED → OPEN |
| `circuitBreaker.resetTimeoutMs` | 30_000 | Cooldown antes de HALF_OPEN |
| `circuitBreaker.halfOpenMax` | 2 | Tope de probes concurrentes (sin efecto real en RPC CB, sin probeCount) |
| `retry.maxRetries` | 3 | Reintentos exponenciales |
| `retry.baseDelayMs` | 200 | Delay base |
| `retry.maxDelayMs` | 10_000 | Delay máximo con jitter |
| `timeoutMs` | 10_000 | Timeout por intento |

**Pipeline de resiliencia** (orden de ejecución por request):

```
request → checkCB → retryRequest (exponential backoff, retryable only) → refResetFailureCount (success)
                                                              → catchCause → refIncrementFailure (on any cause)
                                                              → wrapWithTimeout (timeoutMs)
                                                              → controller.abort() on timeout
```

1. **CB check**: `checkCB(ref, halfOpenMax, method)` — transición auto OPEN→HALF_OPEN, rechaza si OPEN o HALF_OPEN ≥ halfOpenMax.
2. **Retry**: `retryRequest()` envuelve `originalRequest(args, opts)` en `Effect.tryPromise({ try, catch })` con `Effect.retry({ while: isRetryableError, schedule })`. Solo reintentos para errores retryable.
3. **CB failure**: `catchCause` → `refIncrementFailure(ref, threshold, resetTimeoutMs)` en cualquier caso (timeout, revert, network) — el CB no discrimina.
4. **CB success**: `refResetFailureCount(ref)` tras éxito en `retryWithCB`.
5. **Timeout**: `wrapWithTimeout()` envuelve todo con `Effect.timeout(timeoutMs)`. Si es timeout, se aborta el `AbortController` y se lanza `RpcTimeoutError`.
6. **Defense-in-depth**: `setTimeout(() => controller.abort(), timeoutMs + 100)` — aborta incluso si la fiber interruption no llegó al transport.

**Circuit breaker**: `cb-state-machine.ts` con estados `CBState = 'CLOSED' | 'OPEN' | 'HALF_OPEN'` (UPPER-CASE). Sin `probeCount` — la variante RPC no tiene concepto de probe. Usa `Ref.makeUnsafe<CBState>(CB_INITIAL_STATE)` por cliente.

**Composición de módulos**:
- CB: cb-state-machine.ts (apps/worker/src/infra/cb-state-machine.ts — states, transitions, Ref helpers)
- Retry: inline `buildRetrySchedule()` (no se usa `withEffectRetry`)
- Timeout: `Effect.timeout()` + `AbortController`
- Logger: `effectLogger.info('rpc:resilience_enabled')` en `wrapWithResilience()`
- Error classification: `isRetryableError` de `error-classification.ts`

**Typed errors**:

| Error | Campos | Cuándo se lanza |
|-------|--------|-----------------|
| `RpcTimeoutError` | `method`, `attempts`, `cause?`, `message` | `Effect.timeout()` supera `timeoutMs`. Se usa `Cause.isTimeoutError(err)` (no duck-typing) |
| `RpcCircuitOpenError` | `method`, `attempts`, `message` | `checkCB()` rechaza si circuito OPEN o HALF_OPEN ≥ halfOpenMax |

**AbortSignal merge**: `buildFetchOpts()` usa `AbortSignal.any()` para unir fiber signal, controller signal (timeout), y caller's signal (si lo pasa en opts). Si no se mergeara, el caller no podría cancelar sus propias requests.

**No-responsabilidades**:
- Este SUT no define INV-X propio. La lógica de CB está cubierta implícitamente por `cb-state-machine.ts` + `effect-circuit-breaker.boundary.test.ts`. El retry se prueba como pipeline en `effect-rpc-layer.test.ts`.

## §6 SUT 5 — effect-listener-resilience (resiliencia de listener)

`apps/worker/src/events/effect-listener-resilience.ts` — resiliencia Effect-based para event listeners de viem. F2 de ADR 0009.

**Nota de ubicación**: El archivo vive en `events/`, no en `infra/`. Se incluye aquí por ser un SUT transversal de resiliencia.

**Responsabilidades**:
- Construir schedules de reconexión exponenciales con jitter para `resilientResubscribe()`.
- Proveer wrappers de timeout para operaciones del listener.
- Gestionar CB de suscripción (recuperación de RPC caída).
- Mantener checkpoint atómico del último block procesado (handle reorgs).
- Deduplicar eventos por `txHash:logIndex` key.

**API pública**:

| Función | Firma | Descripción |
|---------|-------|-------------|
| `buildReconnectSchedule(maxRetries, baseDelayMs, maxDelayMs)` | `number × number × number → Schedule<unknown>` | Schedule de reconexión con backoff lineal (×2) + jitter [0.5, 1.0] |
| `withTimeout(operation, timeoutMs, operationName)` | `Effect<T> × ms × string → Effect<T, ListenerTimeoutError>` | Envuelve un Effect con timeout |
| `checkListenerCB(ref)` | `Ref<ListenerCBState> → Effect<void, ListenerCircuitOpenError>` | Verifica que el CB no esté abierto |
| `getListenerCBState(ref)` | `Ref<ListenerCBState> → ListenerCBState` | Lee estado CB (auto-transiciona) |
| `recordListenerFailure(ref)` | `Ref<ListenerCBState> → void` | Registra fallo → incrementa failureCount |
| `recordListenerSuccess(ref)` | `Ref<ListenerCBState> → void` | Registra éxito → resetea failureCount |
| `getListenerCBState(key, options?)` | `object × opts? → Ref<ListenerCBState>` | Obtiene o crea CB state para una key |
| `makeCheckpointRef(initial?)` | `bigint? → Ref<bigint>` | Crea checkpoint atómico |
| `advanceCheckpointAtomic(ref, newBlock)` | `Ref<bigint> × bigint → Promise<void>` | Avanza checkpoint solo si `newBlock > current` |
| `getCheckpoint(ref)` | `Ref<bigint> → bigint` | Lee checkpoint actual |
| `deduplicateEvent(seenRef, key)` | `Ref<Set> × string → boolean` | true si el evento es nuevo, false si duplicado |
| `eventKey(log)` | `Log → string` | Key = `${txHash}:${logIndex}` |
| `handleRemovedLogs(logs, checkpoint)` | `Log[] × bigint → bigint` | Retrocede checkpoint para logs removidos (reorg) |
| `resilientResubscribe(deps, cbRef, options?)` | `ResubscribeDeps × Ref? × opts? → Promise<(() => void) \| null>` | Reconexión con retry + error logging |

**Opciones** (`ListenerResilienceOptions`):

| Opción | Default | Descripción |
|--------|---------|-------------|
| `retry.maxRetries` | 5 | Máximo de reconexiones |
| `retry.baseDelayMs` | 1_000 | Delay base (1s) |
| `retry.maxDelayMs` | 30_000 | Delay máximo (30s) |
| `timeout.pollTimeoutMs` | — | Timeout para polling |
| `timeout.getLogsTimeoutMs` | — | Timeout para getLogs |
| `circuitBreaker.failureThreshold` | 3 | Fallos → OPEN |
| `circuitBreaker.resetTimeoutMs` | 30_000 | Cooldown |
| `circuitBreaker.halfOpenMax` | 1 | Max probes concurrentes |
| `SWEEP_TIMEOUT_MS` | 30_000 | Timeout constante para sweep |

**Circuit breaker**: Mismo patrón de `cb-state-machine.ts` (UPPER-CASE: `CLOSED` / `OPEN` / `HALF_OPEN`). Estado por key via `WeakMap<object, Ref.Ref<ListenerCBState>>`. `autoTransitionHalfOpen()` verifica `state === 'OPEN' && Date.now() >= nextAttemptAt`.

**Checkpoint atómico**: `advanceCheckpointAtomic()` usa `Ref.update()` para avanzar solo si `newBlock > current`. Monotonía garantizada para handle reorgs.

**Dedup de eventos**: `deduplicateEvent()` verifica y agrega `txHash:logIndex` en un `Ref<Set<string>>`. Retorna `false` si ya visto.

**Reorg handling**: `handleRemovedLogs()` filtra logs con `.removed === true`, extrae `blockNumber`, retrocede el checkpoint al `parentBlock` más cercano al checkpoint actual.

**Typed errors**:

| Error | Campos | Cuándo se lanza |
|-------|--------|-----------------|
| `ListenerTimeoutError` | `operation`, `timeoutMs` | `Effect.timeout()` supera el tiempo |
| `ListenerCircuitOpenError` | `operation`, `failures` | `checkListenerCB()` rechaza OPEN |

**Estados CB**: `CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN'` (UPPER-CASE, igual que `cb-state-machine.ts`).

**`resilientResubscribe`**: Pipeline `Effect.try { subscribe } → Effect.tapError { onError } → Effect.retry(buildReconnectSchedule) → Effect.catch(() → null)`. El CB fail-fast se ejecuta en el tick de polling, no aquí.

**No-responsabilidades**:
- No gestiona la conexión WS real — solo las operaciones de reconexión y checkpoint.
- No se usa CB en `resilientResubscribe` (el CB de listener se usa en el polling tick, no en la reconexión).

**INV-X**: `INV-ListenerCheckpointMonotonic`, `INV-ListenerEventKeyDedup` — property tests dedicados en `effect-listener-resilience.property.test.ts`.

## §7 SUT 6 — effect-operator-resilience (resiliencia de operator)

`apps/worker/src/operator/effect-operator-resilience.ts` — primitives Effect-based para resiliencia de operator wallet. F3 de ADR 0009. Mismo patrón F1 (plain functions, typed errors, Effect Schedule).

**Nota crítica**: Este módulo es la *test-only seam* — combina efectos puros sin I/O. Los callers lo integran con `NonceQueue.sync()`, `VolumeCap`, `BalanceMonitor`, y `clients.ts`.

**Responsabilidades**:
- Clasificar errores como determinísticos (revert) o transitorios (RPC error)。
- Construir schedule de retry exponencial con jitter.
- Aplicar gas caps (floor + cap) a params de gas.
- Simular pre-send para detectar reverts antes de enviar tx。
- Enviar tx con retry para errores transitorios。

**API pública**:

| Función | Firma | Descripción |
|---------|-------|-------------|
| `buildOperatorRetrySchedule(maxRetries, baseDelayMs, maxDelayMs)` | `number × number × number → Schedule<unknown>` | Retry exponencial ×2 + jitter [0.5, 1.0] |
| `enforceOperatorGasCaps(params)` | `GasParams → GasParams` | Aplica floor (20 gwei) + cap (200 gwei) |
| `simulatePreSend(simulate, send, method, address)` | `Effect<T> × Effect→Effect<txHash> × string × address → Effect<txHash, OperatorSimulationError>` | Simula + envía, eleva revert a error typed |
| `sendOperatorTransaction(send, method)` | `Effect<txHash> × string → Effect<txHash, OperatorTransientError>` | Send con retry transitorio + catch typed errors |
| `isDeterministicRevert(error)` | `unknown → boolean` | `execution reverted`, `call revert exception`, `insufficient funds`, `ContractFunctionExecutionError` |
| `isTransientOperatorError(error)` | `unknown → boolean` | `ECONNRESET`, `ETIMEDOUT`, `ECONNREFUSED`, `rate limit`, `nonce too low`, `replacement underpriced`, `-32005`, `-32009`, `timeout`, `socket hang up` |
| `extractRevertData(err)` | `unknown → 0x...` | Extracta revert data de cadena de causas viem (hasta 5 niveles, fallback `0x08c379a0`) |

**Constants**:

| Constante | Valor | Descripción |
|-----------|-------|-------------|
| `GAS_FLOOR_PRIORITY_FEE` | 20 gwei | Precio mínimo de prioridad |
| `GAS_FEE_CAP` | 200 gwei | Precio máximo de gas |
| `DEFAULT_OPERATOR_RETRY_MAX` | 3 | Reintentos |
| `DEFAULT_OPERATOR_RETRY_BASE_MS` | 500 | Delay base |
| `DEFAULT_OPERATOR_RETRY_MAX_MS` | 10_000 | Delay máximo |
| `DEFAULT_OPERATOR_TIMEOUT_MS` | 15_000 | Timeout por intento |
| `FALLBACK_REVERT_DATA` | `0x08c379a0` | Error(string) selector |

**Pipeline de `sendOperatorTransaction`**:

```
sendEffect
  → Effect.retry({ while: isTransientOperatorError, schedule })
  → catchCause → classify → fail typed error:
    - isDeterministicRevert → OperatorDeterministicRevertError
    - Cause.isTimeoutError → OperatorTimeoutError
    - else → OperatorTransientRpcError
```

**Simulación pre-send** (`simulatePreSend`):
1. Ejecuta `simulateEffect`.
2. Si revert → captura revert data y eleva a `OperatorSimulationError` (send nunca se ejecuta).
3. Si éxito → ejecuta `sendEffect(result)`.

**No circuit breaker**: No se aplica CB porque las writes son secuenciales via `NonceQueue`. El CB no protege contra nada adicional cuando solo hay una operación a la vez.

**Gas clamping** (`enforceOperatorGasCaps`):
1. Aplica `enforceGasCaps()` de `rbf.ts` (cap de 200 gwei).
2. Asegura que `maxPriorityFeePerGas >= GAS_FLOOR_PRIORITY_FEE` (20 gwei).

**Typed errors**:

| Error | Campos | Cuándo se lanza |
|-------|--------|-----------------|
| `OperatorSimulationError` | `method`, `revertData`, `contractAddress` | `simulatePreSend` detecta revert en la simulación |
| `OperatorTransientRpcError` | `method`, `cause?`, `attempts` | `sendOperatorTransaction` falla con error no retryable después del retry |
| `OperatorTimeoutError` | `method`, `timeoutMs`, `attempts` | `sendOperatorTransaction` supera el timeout |
| `OperatorDeterministicRevertError` | `method`, `revertData` | `sendOperatorTransaction` falla con revert determinístico |

**INV-X**: `INV-OperatorGasCapsBounded`, `INV-OperatorErrorClassificationStable` — property tests dedicados en `effect-operator-resilience.property.test.ts`.

## §8 Cross-cutting concerns

- **Aislamiento entre SUTs**: los 6 SUTs no se comunican entre sí (zero coupling). Ningún property test debe depender del estado de otro.
- **Composición esperada**:
  - `withEffectRetry` envuelve llamadas RPC en sagas (ej. `create-duel-saga.ts`).
  - `effect-circuit-breaker.ts` (saga CB, lowercase) se usa directamente en sagas.
  - `cb-state-machine.ts` (RPC CB, UPPER-CASE) se usa en `effect-rpc-layer.ts`.
  - CB del listener se usa en `effect-listener-resilience.ts` (polling tick, no en `resilientResubscribe`).
  - `effect-operator-resilience.ts` se integra con `NonceQueue.sync()`, `VolumeCap`, `BalanceMonitor`, y `clients.ts`.
  - `effect-rpc-layer.ts` se usa para envolver `PublicClient` en los callers que necesitan resiliencia RPC.
- **Log structured (proyecto; `rules/security-logging.md`, antes `AGENTS.md` §worker)**: todo log debe ser `logger.{level}(action, payload)` con `action` como string corto (`mutex:contention`, `circuit:transition`, `effect_retry:attempt_failed`, `rpc:resilience_enabled`, `operator:retry_attempt`, `listener:reconnect`).
- **`effect-logger.ts`**: `apps/worker/src/infra/effect-logger.ts` — envuelve `logger` en `Effect.sync` lazy. Construir el Effect no invoca logger; ejecutarlo sí.
- **CB state convention**: hay dos convenios de estado coexistiendo — `effect-circuit-breaker.ts` usa minúsculas (`closed`/`open`/`half-open`) y `cb-state-machine.ts` + `effect-listener-resilience.ts` usan UPPER-CASE (`CLOSED`/`OPEN`/`HALF_OPEN`). No confundir.

## §9 Test architecture

- **Framework**: Vitest 4.1 con `pool: 'forks'` (`docs/product/CONVENTIONS.md`; antes «AGENTS.md worker»).
- **Property library**: `fast-check` 4.7 (`fc.assert(fc.asyncProperty(...))`).
- **Timers**: `vi.useFakeTimers()` + `vi.advanceTimersByTime` / `advanceTimersByTimeAsync` para CircuitBreaker (Date.now) y withEffectRetry (fork/join con fake timers).
- **Mocks**: módulo-level `vi.mock('../logger.js', ...)` para suprimir IO; SUTs reales sin spy.
- **Anti-patterns aplicados desde commit 1** (cross-grade-up Engram #1019):
  - property-test-no-op-coverage: cada property assertea side-effect observable (`mock.calls`, return value), no input.
  - branch-coverage-property-test-gap: cuando un SUT tiene branches mutuamente excluyentes, split en 2 it() blocks.
  - arbitrary-bootstrap-collision: `addressFromSeed(n+1)` para evitar zero-address.
  - property-test-mock-leak: `(spy as Mock).mockClear()` como PRIMERA línea del property body cuando se assertea sobre `mock.calls.filter()` — el shrink converge a counterexample mínimo y acumula calls entre iteraciones.
- **`numRuns` por property**: 20-25 (balance entre cobertura y CI time).
- **Nuevos archivos de test** (post-ADR-0009):
  - `effect-rpc-layer.test.ts` — integration tests para pipeline de resiliencia RPC (CB + retry + timeout). No son property tests.
  - `effect-listener-resilience.test.ts` — integration tests para listener resilience. `effect-listener-resilience.property.test.ts` — property tests (INV-ListenerCheckpointMonotonic, INV-ListenerEventKeyDedup).
  - `effect-operator-resilience.test.ts` — integration tests para operator resilience. `effect-operator-resilience.property.test.ts` — property tests (INV-OperatorGasCapsBounded, INV-OperatorErrorClassificationStable).
  - `effect-retry.property.test.ts` — property test dedicado (INV-RetryBoundedAttempts).
  - Los 3 nuevos INV-X para retry, listener y operator están cubiertos por property tests dedicados.

## §10 Distributed lock semantics — PlayerMutex profundo

Algoritmo: `SET key token NX PX ttl` (atomic) + Lua `if GET key == token then DEL key end` (atomic compare-and-delete).

**Por qué single-key SETNX (no Redlock)**:
- CryptoDuels = single Redis instance (Railway), no Redis Cluster ni Sentinel.
- Lock duration: 10s — corto, cubre operaciones de queue join/leave.
- Si el worker crashea con lock activo: TTL libera automáticamente.
- Para Redis distribuido: upgrade a Redlock (no en este SUT).

**Compare-and-delete por qué via Lua**: es atómico server-side. Sin Lua, un GET + DEL en dos round-trips puede borrar lock de otro caller que regeneró el lock entre medias.

## §11 State machine semantics — CircuitBreaker (ambos formatos de estado)

Dos módulos de circuit breaker coexisten en el worker, cada uno con su convención de estado:

| Módulo | Path | Convención de estados | Observaciones |
|--------|------|-----------------------|---------------|
| `effect-circuit-breaker.ts` | `apps/worker/src/infra/effect-circuit-breaker.ts` | `'closed'` \|\| `'open'` \|\| `'half-open'` (minúsculas) | CB para sagas. Tiene `probeCount` (múltiples probes concurrentes en HALF_OPEN). Usa `Ref.modify` atomic guard. Typed error: `CircuitOpenFailure` |
| `cb-state-machine.ts` | `apps/worker/src/infra/cb-state-machine.ts` | `'CLOSED'` \|\| `'OPEN'` \|\| `'HALF_OPEN'` (UPPER-CASE) | CB para RPC layer (`effect-rpc-layer.ts`). Sin `probeCount` (solo 1 probe a la vez). Typed errors: `RpcCircuitOpenError`, `RpcTimeoutError` |

**Máquina de estados (ambas variantes comparten la misma semántica)**:

```
       failure >= threshold
CLOSED ─────────────────► OPEN
  ▲                         │
  │                         │ Date.now() >= nextAttemptAt
  │ probe success           ▼
  └──────────── HALF_OPEN ◄──┘
                  │
                  │ probe fail (o probe limit reached)
                  ▼
                OPEN
```

**Duplicación intencional**: El comentario de `cb-state-machine.ts` justifica la duplicación: unificarlos forzaría un módulo a llevar campos no usados y comprometería el `Ref.modify` guard en `effect-circuit-breaker.ts` (A13).

## §12 Backoff + jitter semantics — withEffectRetry profundo

Decorrelated jitter (AWS):
```
delay_n = Duration.exponential(baseDelay).pipe(
  modifyDelay(() => randomBetween(0.5, 1.0) * delay)
)
```

**Por qué decorrelated** vs full jitter o exponencial puro:
- Full jitter (`random(0, baseDelay * 2^n)`): puede colapsar varios reintentos en un instante (thundering herd).
- Exponencial puro (`baseDelay * 2^n`): sincronización perfecta entre clientes que fallaron al mismo tiempo.
- Decorrelated: usa el delay anterior como cota superior dinámica → progresión suave y desincronizada entre clientes.

**Cota**: `Schedule.upTo({ times: maxRetries })` limita el número de reintentos.

**Fiber/join para fake-timers**: `Effect.runFork` + `Fiber.join` aseguran que los timers internos del Schedule estén registrados ANTES de que las tests avancen el tiempo fake.

## §13 Invariant tests breakdown (property + boundary)

La sección mezcla deliberadamente dos familias: property tests (fast-check) y el test de
boundary del circuit breaker, que cubre sus invariantes por transiciones de estado
observables. Se listan juntos porque comparten trazabilidad a los mismos INV-X.

| File | INV-X cubiertas | it() blocks | Razón del split |
|------|-----------------|------------:|------------------|
| `player-mutex.property.test.ts` | INV-MutexNXSemantics, INV-MutexNullOnNonOK, INV-MutexTokenIsolation | 3 | 3 invariantes ortogonales sobre el mismo SUT, cada una con arbitrary distinto |
| `effect-circuit-breaker.boundary.test.ts` | INV-CircuitClosedThresholdBound, INV-CircuitOpenFailFast, INV-CircuitHalfOpenProbeOutcome | 7 | Transiciones de estado verificadas por it() de integración de boundary (threshold→OPEN, fail-fast, probes HALF_OPEN) |
| `effect-retry.property.test.ts` | INV-RetryBoundedAttempts | 1 | Una invariante de cota de attempts sobre withEffectRetry |
| `effect-listener-resilience.property.test.ts` | INV-ListenerCheckpointMonotonic, INV-ListenerEventKeyDedup | 2 | Monotonía de checkpoint y dedup de eventos — dos propiedades ortogonales |
| `effect-operator-resilience.property.test.ts` | INV-OperatorGasCapsBounded, INV-OperatorErrorClassificationStable | 2 | Gas clamping y estabilidad de clasificación — dos propiedades ortogonales |

> **Nota**: No existen `retry.test.ts`, `listener.test.ts` ni `operator.test.ts` como property tests adicionales — los 5 INV-X nuevos (retry, listener, operator) están cubiertos por los 3 nuevos archivos de property tests listados arriba. La cobertura total es behavioral + property.

Total: 11 INV-X / 15 it() blocks (3 player-mutex + 7 circuit-breaker + 1 retry + 2 listener + 2 operator).

## §14 Coverage gap — INV-RetryBoundedAttempts

**Estado actual**: ✅ **Cerrado el 2026-09-19**. `effect-retry.property.test.ts` verifica `INV-RetryBoundedAttempts` — para `maxRetries = K` (random ∈ [1, 10]), un Effect que siempre falla se ejecuta exactamente `K+1` veces antes de propagar `RetryExhaustedError`.

**Cobertura indirecta**: Las tests de `effect-rpc-layer.test.ts` verifican retry como parte del pipeline RPC (`wrapWithResilience` → `retryRequest` con `Effect.retry({ while: isRetryableError, schedule })`). Las tests de `effect-operator-resilience.test.ts` verifican retry del operator. Pero ninguna validaba formalmente la cota de `K+1` ejecuciones — ahora cubierto por `effect-retry.property.test.ts`.

## §15 Coverage gap — listener/operator INV-X

**Estado actual**: ✅ **Cerrado el 2026-09-19**. Se definieron y verificaron los siguientes INV-X:

- `INV-ListenerCheckpointMonotonic` → `effect-listener-resilience.property.test.ts` (`advanceCheckpointAtomic` nunca retrocede, final = running max)
- `INV-ListenerEventKeyDedup` → `effect-listener-resilience.property.test.ts` (`deduplicateEvent` deduplica solo pares repetidos)
- `INV-OperatorGasCapsBounded` → `effect-operator-resilience.property.test.ts` (`enforceOperatorGasCaps` clampa dentro de [floor, cap])
- `INV-OperatorErrorClassificationStable` → `effect-operator-resilience.property.test.ts` (`isDeterministicRevert` + `isTransientOperatorError` son estables y mutuamente excluyentes)

**Recomendación pendiente**: `sendOperatorTransaction` no tiene INV-X para verificar que clasifica correctamente un revert determinístico como `OperatorDeterministicRevertError` — cubierto por integration test en `effect-operator-resilience.test.ts` (behavioral).

## §16 Traceability

### A. Tests por SUT

| SUT | Archivo de test | Tipo |
|-----|-----------------|------|
| PlayerMutex | `apps/worker/src/infra/player-mutex.property.test.ts` | Property tests (fast-check) |
| CircuitBreaker (Effect) | `apps/worker/src/infra/effect-circuit-breaker.boundary.test.ts` | Boundary tests (Vitest) |
| RPC Layer (CB + Retry + Timeout) | `apps/worker/src/infra/effect-rpc-layer.test.ts` | Integration tests |
| Logger (Effect) | `apps/worker/src/infra/effect-logger.test.ts` | Unit tests |
| Listener Resilience | `apps/worker/src/events/effect-listener-resilience.test.ts` (integration) + `effect-listener-resilience.property.test.ts` (property: INV-ListenerCheckpointMonotonic, INV-ListenerEventKeyDedup) | Integration + Property tests |
| Operator Resilience | `apps/worker/src/operator/effect-operator-resilience.test.ts` (integration) + `effect-operator-resilience.property.test.ts` (property: INV-OperatorGasCapsBounded, INV-OperatorErrorClassificationStable) | Integration + Property tests |
| withEffectRetry | `apps/worker/src/infra/effect-retry.property.test.ts` (property: INV-RetryBoundedAttempts) + `materialize-duel-from-receipt.effect-retry.test.ts` (integration) | Property + Integration tests |

### B. Q1-Q9 senior questions → tests

| Q | Pregunta senior | INV-X relacionada |
|---|-----------------|-------------------|
| Q1 | ¿El lock previene race entre 2 acquires concurrentes? | INV-MutexNXSemantics (verifica el flag NX que da la garantía) |
| Q2 | ¿Una respuesta ambigua de Redis libera el lock por error? | INV-MutexNullOnNonOK |
| Q3 | ¿Un refactor de release puede borrar el lock de otro caller? | INV-MutexTokenIsolation |
| Q4 | ¿El breaker se abre exactamente al threshold, sin off-by-one? | INV-CircuitClosedThresholdBound |
| Q5 | ¿En OPEN, alguna call invoca el dependency caído? | INV-CircuitOpenFailFast |
| Q6 | ¿Una probe HALF_OPEN incierta deja el breaker oscilando? | INV-CircuitHalfOpenProbeOutcome (split success/failure) |
| Q7 | ¿Un fault permanente loop infinito del retry? | INV-RetryBoundedAttempts (con `effect-retry.property.test.ts` — gap cerrado) |
| Q8 | ¿shouldRetry false pero retry sigue? | cubierto por `resilient-rpc.test.ts` (revert → throws immediately) |
| Q9 | ¿Fiber interrupt vs sleep activo? | cubierto por `materialize-duel-from-receipt.effect-retry.test.ts` (fork/join de withEffectRetry) |

## §17 Mock leak counterexample pin (anti-pattern formalizado P3.3)

Aplicable a property tests que asserten sobre `logger.{warn,error,info}.mock.calls.filter(...)`:

```typescript
await fc.assert(
  fc.asyncProperty(
    fc.string({ minLength: 1, maxLength: 16 }),
    async (input) => {
      // FIRST line of property body — clear module-level spy
      (logger.warn as ReturnType<typeof vi.fn>).mockClear();

      // ... rest of property body
    },
  ),
  { numRuns: 20 },
);
```

**Razón**: el shrink de `fast-check` converge a counterexample mínimo (e.g., `' '`) iterativamente. Sin `mockClear`, `logger.warn.mock.calls` acumula entre iteraciones del shrink AND entre `numRuns`, masking regressions where a single run logs zero events.

## §18 Decision log

1. **Sub-pattern REWRITE-espejo (no ENRICH)** — no hay constitución previa para `worker/infra`. ENRICH (#1014) NO aplica.
2. **6 SUTs en una constitución** — las invariantes son ortogonales pero el dominio es coherente (resiliencia transversal). Doc separado por clase generaría drift.
3. **11 INV-X distribución 3-3-1-2-2** — PlayerMutex y CircuitBreaker tienen surface APIs más ricas; Retry tiene una invariante profunda. Listener y operator tienen 2 INV-X cada uno (checkpoint, dedup, gas caps, classification stability). RPC layer sin INV-X propio (se testea como pipeline).
4. **No invariante sobre jitter aleatorio** — el output es no-determinista por diseño. Cota observable está cubierta por la cota de attempts.
5. **CircuitBreaker no-test concurrency** — el breaker no es thread-safe en JS (single-threaded event loop), pero el test de halfOpenMax con pending Promise ya cubre el caso example. Property no aporta aquí.
6. **PlayerMutex sin Redis real en property** — mockear el SUT con un Map<key, token> sería re-implementar Redis. Las invariantes observables son sobre el contrato del cliente Redis (args + branches sobre respuestas), no sobre semantics internas de Redis.
7. **`numRuns: 20-25`** — consistente con P3.1/P3.2/P3.3. Balance CI-time vs cobertura.
8. **No mutation testing en P3.4** — diferido (consistente con P3.1/P3.2/P3.3 cuando los SUTs ya tenían example tests robustos). Mutation se evalúa post-merge si aparece regresión.
9. **Branch-coverage split en INV-CircuitHalfOpenProbeOutcome** — sin split, un property test único podría shrink a sólo success o sólo failure y dejar la otra branch sin verificar.
10. **`isFailure` predicate cubierto por example, no property** — el predicate es una función custom del usuario; un property sobre arbitrary predicates testaría el caller, no el SUT.
11. **Force-mixed arbitraries no necesario aquí** (a diferencia de heartbeat en P3.3) — los SUTs no tienen filtros que requieran cardinalidad ≥1 en cada categoría.
12. **Audit trail de fixes** — cualquier fix posterior al merge debe documentarse en Engram con `topic_key: bugfix/infra-{sut}-{descripcion}`.
13. **Migración Effect-TS completada (ADR 0009 F1-F4)** — `circuit-breaker.ts` y `retry.ts` (bridge files) fueron eliminados. Los CBs se unificaron en `effect-circuit-breaker.ts` (saga, lowercase states) y `cb-state-machine.ts` (RPC, UPPER-CASE states). El listener resilience (F2) se añadió en `effect-listener-resilience.ts`. El operator resilience (F3) se añadió en `effect-operator-resilience.ts`. Ver ADR 0009 sección "F2-F5 Roadmap" → F1-F4 completados.
14. **Rework post-ADR-0009 (2026-09-19)** — La constitución se reescribió para cubrir los 3 nuevos SUTs: `effect-rpc-layer.ts` (CB+retry+timeout inline, §5), `effect-listener-resilience.ts` (reconexión+checkpoint+dedup, §6), y `effect-operator-resilience.ts` (gas clamping+simulación+retry operator, §7). Se documentaron los gaps de coverage: INV-RetryBoundedAttempts sin test dedicado (§14), listener/operator sin INV-X (§15). Se agregaron los nuevos typed errors y funciones al glossary (§17).
15. **Closure de gaps (2026-09-19)** — Se añadieron 4 INV-X nuevos y `INV-RetryBoundedAttempts` — que ya existía en §1 — recibió su test dedicado: (§4, `effect-retry.property.test.ts`), `INV-ListenerCheckpointMonotonic` y `INV-ListenerEventKeyDedup` (§6, `effect-listener-resilience.property.test.ts`), `INV-OperatorGasCapsBounded` y `INV-OperatorErrorClassificationStable` (§7, `effect-operator-resilience.property.test.ts`). Los gaps §14 y §15 ahora están cerrados. Total: 11 INV-X sobre 6 SUTs.

## §19 Glossary

- **SUT**: System Under Test — el código que el property test verifica.
- **INV-X**: Invariante numerada (X = ID estable) — propiedad universal del SUT.
- **REWRITE-espejo**: sub-pattern P3.X cuando se crea constitución desde cero, copiando estructura de WS-SERVER-CONSTITUTION (#1014).
- **ENRICH**: sub-pattern P3.X cuando se enriquece constitución existente con sección property tests (no aplica aquí).
- **Decorrelated jitter**: algoritmo AWS de retry donde `delay_n = randomBetween(0.5, 1.0) * delay_{n-1}`.
- **Compare-and-delete**: idiom Redis para release de lock — DEL ejecuta sólo si el value matchea el token esperado.
- **NX**: flag Redis SET — "set if Not eXist". Garantiza atomic acquisition.
- **PX**: flag Redis SET — TTL en milisegundos.
- **Effect-TS**: Effect-TS 4.0.0-rc.115 — runtime de effects con Ref, Schedule, Fiber. Producción para RPC resilience (ADR 0009).
- **CircuitOpenFailure**: Typed error (`Data.TaggedError('CircuitOpenFailure')`) lanzado por `effect-circuit-breaker.ts` cuando se llama `run()` en circuito abierto. Campos: `name`, `message`.
- **RpcCircuitOpenError**: Typed error (`Data.TaggedError('RpcCircuitOpenError')`) lanzado por `effect-rpc-layer.ts` cuando el CB de RPC está abierto. Campos: `method`, `attempts`, `message`.
- **RpcTimeoutError**: Typed error (`Data.TaggedError('RpcTimeoutError')`) lanzado por `effect-rpc-layer.ts` cuando una RPC supera el timeout. Campos: `method`, `attempts`, `cause`, `message`.
- **ListenerCircuitOpenError**: Typed error (`Data.TaggedError('ListenerCircuitOpenError')`) lanzado por `effect-listener-resilience.ts` cuando el CB del listener está abierto. Campos: `operation`, `failures`.
- **ListenerTimeoutError**: Typed error (`Data.TaggedError('ListenerTimeoutError')`) lanzado por `effect-listener-resilience.ts` cuando un listener supera el timeout. Campos: `operation`, `timeoutMs`.
- **RetryExhaustedError**: Typed error (`Data.TaggedError('RetryExhaustedError')`) lanzado por `effect-retry.ts` cuando se agotan los reintentos. Campos: `attempts`, `lastError`, `message`.
- **withEffectRetry**: Función principal de retry en `effect-retry.ts`. Ejecuta un Effect con retry exponencial + jitter + cota de intentos.
- **effectLogInfo / effectLogWarn / effectLogError / effectLogDebug**: Functions que envuelven `logger` en `Effect.sync` lazy (build time no loguean, run time sí).
- **effectLogger**: Object const con `info`, `warn`, `error`, `debug` methods — conveniencia wrapper.
- **isRetryableError**: Predicate de `error-classification.ts` — clasifica errores como retryable o determinísticos.
- **`Ref.modify`**: Operación atómica Effect para check-and-increment en circuit breakers (evita races en HALF_OPEN probe counting).
- **Fiber.join**: Patrón fake-timer compatible — `Effect.runFork` + `Fiber.join` para eager scheduling en tests con `vi.useFakeTimers()`.
- **`halfOpenMax`**: Tope de probes simultáneos en HALF_OPEN para no DDoS-ear al dependency.
- **`failureThreshold`**: Número de fallos consecutivos en CLOSED antes de abrir el circuito.
- **AbortSignal**: API estándar para cancelación cooperativa; los signals se mergean con `AbortSignal.any()`.
- **Token isolation**: Propiedad de que el token usado en `release` es el mismo generado en `acquire` — sin esto, compare-and-delete falla.
- **Mock leak**: Anti-pattern donde `mock.calls` acumula entre iteraciones de shrink/numRuns; `mockClear()` como primera línea del property body lo previene.
- **WeakMap**: Patrón de state management para CBs (RPC layer, listener) — state por-key sin memory leaks (GC automático cuando el key se libera).
- **OperatorSimulationError (`Data.TaggedError('OperatorSimulationError')`) lanzado por `effect-operator-resilience.ts` cuando `simulatePreSend` detecta revert en la simulación. Campos: `method`, `revertData`, `contractAddress`.
- **OperatorTransientRpcError**: Typed error (`Data.TaggedError('OperatorTransientRpcError')`) lanzado por `effect-operator-resilience.ts` cuando el send falla con error transitorio después del retry agotado. Campos: `method`, `cause?`, `attempts`.
- **OperatorTimeoutError**: Typed error (`Data.TaggedError('OperatorTimeoutError')`) lanzado por `effect-operator-resilience.ts` cuando el send supera el timeout. Campos: `method`, `timeoutMs`, `attempts`.
- **OperatorDeterministicRevertError**: Typed error (`Data.TaggedError('OperatorDeterministicRevertError')`) lanzado por `effect-operator-resilience.ts` cuando el send falla con revert determinístico. Campos: `method`, `revertData`.
- **NonceQueue**: Cola secuencial de writes para el operator wallet — garantiza que solo una tx se envíe a la vez, eliminando la necesidad de un CB para el operator.
- **GasParams**: Interfaz que define params de gas (maxFeePerGas, maxPriorityFeePerGas, etc.) para transacciones del operator. Clampada por `enforceOperatorGasCaps()`.
- **GAS_FLOOR_PRIORITY_FEE**: 20 gwei — precio mínimo de prioridad para txs del operator.
- **GAS_FEE_CAP**: 200 gwei — precio máximo de gas para txs del operator.
- **FALLBACK_REVERT_DATA**: `0x08c379a0` — Error(string) selector, fallback cuando `extractRevertData` no encuentra data en la cadena de errores viem.
- **isDeterministicRevert**: Función de `effect-operator-resilience.ts` — clasifica errores como determinísticos (revert, insufficient funds, ContractFunctionExecutionError).
- **isTransientOperatorError**: Función de `effect-operator-resilience.ts` — clasifica errores como transitorios (ECONNRESET, rate limit, nonce too low, etc.) pero NO reverts determinísticos.
- **extractRevertData**: Función de `effect-operator-resilience.ts` — extrae revert data de la cadena de errores viem (hasta 5 niveles de causa, fallback `0x08c379a0`).
- **sendOperatorTransaction**: Función principal de send del operator — envuelve sendEffect con retry transitorio y clasifica errores en typed errors.
- **simulatePreSend**: Función de pre-send — ejecuta simulación, si revert eleva a OperatorSimulationError (send nunca se ejecuta), si éxito ejecuta send.