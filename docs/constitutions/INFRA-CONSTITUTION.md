# INFRA Constitution

> Spec ejecutable de los 3 SUTs transversales del worker — `PlayerMutex`, `CircuitBreaker`, `withEffectRetry`.
> Currency: verified against codebase 2026-09-17.
> Patrón P3.X (REWRITE-espejo de WS-SERVER): 7 INV-X distribuidos sobre 3 SUTs en una constitución.
> Fila P3 del TDD-ROADMAP — resiliencia y observabilidad transversales.

## §1 Invariantes formales — 7 INV-X distribuidos

| ID | SUT | Invariante | Por qué importa |
|----|-----|------------|-----------------|
| INV-MutexNXSemantics | PlayerMutex | Toda llamada a `acquire(addr)` invoca `redis.set` con flags `'NX'` + `'PX'` + `ttlMs` configurado, key `lock:player:{addr}` y token UUIDv4 generado vía `randomUUID()` (`node:crypto`) | Sin NX, dos workers podrían sobreescribir el lock; sin PX/TTL, un crash deja el lock eterno |
| INV-MutexNullOnNonOK | PlayerMutex | Cualquier respuesta `≠ 'OK'` de `redis.set` (`null`, `undefined`, `false`, otro string) → `acquire` retorna `null` y NO invoca `redis.eval` | Si una respuesta ambigua se interpretara como éxito, el lock sería ilusorio |
| INV-MutexTokenIsolation | PlayerMutex | El token pasado a `redis.eval` durante `release()` es exactamente el generado en el `acquire` correspondiente (no un valor regenerado, no un valor de otro acquire) | Compare-and-delete depende de eso. Un refactor que use `randomUUID()` dentro de `release()` rompe la propiedad: el caso dominante es que `release()` se vuelve un no-op silencioso (lock leak hasta que TTL expira); en el caso patológico de colisión de UUIDs, DEL ejecuta sobre el lock de otro caller |
| INV-CircuitClosedThresholdBound | CircuitBreaker (effect-circuit-breaker.ts) | Para `threshold = K` (random ∈ [1, 10]), tras `K-1` fallos consecutivos el estado sigue `'closed'`; en el K-ésimo fallo transiciona a `'open'` exactamente | Off-by-one en threshold → breaker se abre antes (UX rota) o después (cascadas no contenidas) |
| INV-CircuitOpenFailFast | CircuitBreaker (effect-circuit-breaker.ts) | En estado `'open'` (con `nextAttemptAt > now`), `run()` NUNCA invoca el Effect envuelto y siempre falla con `CircuitOpenFailure` | Esta es la razón de existir del breaker: cortar la ola de calls a un dependency caído. Si el Effect se ejecuta una sola vez en OPEN, el contrato se rompe |
| INV-CircuitHalfOpenProbeOutcome | CircuitBreaker (effect-circuit-breaker.ts) | En estado `'half-open'`, una probe exitosa transiciona a `'closed'` y resetea `failureCount = 0`; una probe fallida transiciona de vuelta a `'open'`. La atomicidad del `Ref.modify` en HALF_OPEN garantiza que dos fibras no excedan `halfOpenMax` probes concurrentes | El probe es el único momento donde se decide la salud del dependency; la atomicidad del Ref.modify previene races donde dos probes superen el límite y se bombardee el dependency en recuperación |
| INV-RetryBoundedAttempts | withEffectRetry (effect-retry.ts) | Para `maxRetries = K` (random ∈ [1, 10]) y un Effect que siempre falla (retryable), el Effect se ejecuta exactamente `K+1` veces (1 inicial + K reintentos) antes de propagar `RetryExhaustedError` | Sin esta cota, un fault transitorio infinito tumba el worker; con cota fuera-de-uno, el SLO se rompe en silencio |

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

**Implementación verificada**: No existe archivo de test dedicado para `withEffectRetry` — las pruebas del retry están integradas en `effect-rpc-layer.test.ts` y se prueban como parte de la pipeline de resiliencia RPC.

## §5 Cross-cutting concerns

- **Aislamiento entre SUTs**: los 3 SUTs no se comunican entre sí (zero coupling). Ningún property test debe depender del estado de otro.
- **Composición esperada**: `withEffectRetry` envuelve llamadas RPC a través de `effect-rpc-layer.ts`; el CB del saga (`effect-circuit-breaker.ts`) se usa directamente en sagas (ej. `create-duel-saga.ts`); el CB de RPC (`cb-state-machine.ts`) se usa en `effect-rpc-layer.ts`; el CB del listener se usa en `effect-listener-resilience.ts`.
- **Log structured (AGENTS.md `worker.md`)**: todo log debe ser `logger.{level}(action, payload)` con `action` como string corto (`mutex:contention`, `circuit:transition`, `effect_retry:attempt_failed`).
- **`effect-logger.ts`**: `apps/worker/src/infra/effect-logger.ts` — envuelve `logger` en `Effect.sync` lazy. Construir el Effect no invoca logger; ejecutarlo sí.

## §6 Test architecture

- **Framework**: Vitest 4.1 con `pool: 'forks'` (AGENTS.md `worker.md`).
- **Property library**: `fast-check` 4.7 (`fc.assert(fc.asyncProperty(...))`).
- **Timers**: `vi.useFakeTimers()` + `vi.advanceTimersByTime` / `advanceTimersByTimeAsync` para CircuitBreaker (Date.now) y withEffectRetry (fork/join con fake timers).
- **Mocks**: módulo-level `vi.mock('../logger.js', ...)` para suprimir IO; SUTs reales sin spy.
- **Anti-patterns aplicados desde commit 1** (cross-grade-up Engram #1019):
  - property-test-no-op-coverage: cada property assertea side-effect observable (`mock.calls`, return value), no input.
  - branch-coverage-property-test-gap: cuando un SUT tiene branches mutuamente excluyentes, split en 2 it() blocks.
  - arbitrary-bootstrap-collision: `addressFromSeed(n+1)` para evitar zero-address.
  - property-test-mock-leak: `(spy as Mock).mockClear()` como PRIMERA línea del property body cuando se assertea sobre `mock.calls.filter()` — el shrink converge a counterexample mínimo y acumula calls entre iteraciones.
- **`numRuns` por property**: 20-25 (balance entre cobertura y CI time).

## §7 Distributed lock semantics — PlayerMutex profundo

Algoritmo: `SET key token NX PX ttl` (atomic) + Lua `if GET key == token then DEL key end` (atomic compare-and-delete).

**Por qué single-key SETNX (no Redlock)**:
- CryptoDuels = single Redis instance (Railway), no Redis Cluster ni Sentinel.
- Lock duration: 10s — corto, cubre operaciones de queue join/leave.
- Si el worker crashea con lock activo: TTL libera automáticamente.
- Para Redis distribuido: upgrade a Redlock (no en este SUT).

**Compare-and-delete por qué via Lua**: es atómico server-side. Sin Lua, un GET + DEL en dos round-trips puede borrar lock de otro caller que regeneró el lock entre medias.

## §8 State machine semantics — CircuitBreaker (ambos formatos de estado)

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

## §9 Backoff + jitter semantics — withEffectRetry profundo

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

## §10 Property tests breakdown

| File | INV-X cubiertas | it() blocks | Razón del split |
|------|-----------------|------------:|------------------|
| `player-mutex.property.test.ts` | INV-MutexNXSemantics, INV-MutexNullOnNonOK, INV-MutexTokenIsolation | 3 | 3 invariantes ortogonales sobre el mismo SUT, cada una con arbitrary distinto |
| `effect-circuit-breaker.boundary.test.ts` | INV-CircuitClosedThresholdBound, INV-CircuitOpenFailFast, INV-CircuitHalfOpenProbeOutcome | 7 | Transiciones de estado verificadas por it() de integración de boundary (threshold→OPEN, fail-fast, probes HALF_OPEN) |
| `effect-listener-resilience.test.ts` | (listener resilience — reconnect schedule, timeout wrapper, checkpoint atomicity) | — | No tiene property tests dedicados; las invariantes de listener se cubren por tests de integración |

> **Nota**: No existe `retry.property.test.ts` — las tests de retry están integradas en `effect-rpc-layer.test.ts` (las tests de `wrapWithResilience` verifican retry + CB como pipeline). `effect-listener-resilience.test.ts` existe (tests de integración para listener) pero no tiene property tests formales — el listener no es un SUT de la constitución original (se añadió en F2 de ADR 0009 post-escritura de la constitución).

Total (SUTs originales): 7 INV-X / 10 it() blocks (3 player-mutex + 7 circuit-breaker) + tests integradas para retry y listener.

## §11 Traceability

### A. Tests por SUT

| SUT | Archivo de test | Tipo |
|-----|-----------------|------|
| PlayerMutex | `apps/worker/src/infra/player-mutex.property.test.ts` | Property tests (fast-check) |
| CircuitBreaker (Effect) | `apps/worker/src/infra/effect-circuit-breaker.boundary.test.ts` | Boundary tests (Vitest) |
| RPC Layer (CB + Retry + Timeout) | `apps/worker/src/infra/effect-rpc-layer.test.ts` | Integration tests |
| Logger (Effect) | `apps/worker/src/infra/effect-logger.test.ts` | Unit tests |
| Listener Resilience | `apps/worker/src/events/effect-listener-resilience.test.ts` | Integration tests |

### B. Q1-Q9 senior questions → tests

| Q | Pregunta senior | INV-X relacionada |
|---|-----------------|-------------------|
| Q1 | ¿El lock previene race entre 2 acquires concurrentes? | INV-MutexNXSemantics (verifica el flag NX que da la garantía) |
| Q2 | ¿Una respuesta ambigua de Redis libera el lock por error? | INV-MutexNullOnNonOK |
| Q3 | ¿Un refactor de release puede borrar el lock de otro caller? | INV-MutexTokenIsolation |
| Q4 | ¿El breaker se abre exactamente al threshold, sin off-by-one? | INV-CircuitClosedThresholdBound |
| Q5 | ¿En OPEN, alguna call invoca el dependency caído? | INV-CircuitOpenFailFast |
| Q6 | ¿Una probe HALF_OPEN incierta deja el breaker oscilando? | INV-CircuitHalfOpenProbeOutcome (split success/failure) |
| Q7 | ¿Un fault permanente loop infinito del retry? | INV-RetryBoundedAttempts |
| Q8 | ¿shouldRetry false pero retry sigue? | cubierto por `resilient-rpc.test.ts` (revert → throws immediately) |
| Q9 | ¿Fiber interrupt vs sleep activo? | cubierto por `materialize-duel-from-receipt.effect-retry.test.ts` (fork/join de withEffectRetry) |

## §12 Mock leak counterexample pin (anti-pattern formalizado P3.3)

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

## §13 Decision log

1. **Sub-pattern REWRITE-espejo (no ENRICH)** — no hay constitución previa para `worker/infra`. ENRICH (#1014) NO aplica.
2. **3 SUTs en una constitución** — las invariantes son ortogonales pero el dominio es coherente (resiliencia transversal). Doc separado por clase generaría drift.
3. **7 INV-X distribución 3-3-1** — PlayerMutex y CircuitBreaker tienen surface APIs más ricas; Retry tiene una invariante profunda.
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

## §14 Glossary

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