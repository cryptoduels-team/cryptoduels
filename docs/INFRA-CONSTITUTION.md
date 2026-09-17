# INFRA Constitution

> Spec ejecutable de los 3 SUTs transversales del worker — `PlayerMutex`, `CircuitBreaker`, `withRetry`.
> Currency: partially verified 2026-09-16. ✅ Verified: player-mutex.ts exists (108 LoC), effect-circuit-breaker.ts exists (108 LoC), effect-retry.ts exists (actual path). ❌ Not fully verified: test file paths (circuit-breaker.property.test.ts, retry.property.test.ts) may not match actual test files which follow effect-* naming convention. Line counts in header section updated: circuit-breaker.ts→effect-circuit-breaker.ts, retry.ts→effect-retry.ts (migrated to Effect-TS pattern).
> Patrón P3.X (REWRITE-espejo de WS-SERVER): 7 INV-X distribuidos sobre 3 SUTs en una constitución.
> Fila P3 del TDD-ROADMAP — resiliencia y observabilidad transversales.

## §1 Invariantes formales — 7 INV-X distribuidos

| ID | SUT | Invariante | Por qué importa |
|----|-----|------------|-----------------|
| INV-MutexNXSemantics | PlayerMutex | Toda llamada a `acquire(addr)` invoca `redis.set` con flags `'NX'` + `'PX'` + `ttlMs` configurado, key `lock:player:{addr}` y token UUIDv4 generado vía `randomUUID()` (`node:crypto`) | Sin NX, dos workers podrían sobreescribir el lock; sin PX/TTL, un crash deja el lock eterno |
| INV-MutexNullOnNonOK | PlayerMutex | Cualquier respuesta `≠ 'OK'` de `redis.set` (`null`, `undefined`, `false`, otro string) → `acquire` retorna `null` y NO invoca `redis.eval` | Si una respuesta ambigua se interpretara como éxito, el lock sería ilusorio |
| INV-MutexTokenIsolation | PlayerMutex | El token pasado a `redis.eval` durante `release()` es exactamente el generado en el `acquire` correspondiente (no un valor regenerado, no un valor de otro acquire) | Compare-and-delete depende de eso. Un refactor que use `randomUUID()` dentro de `release()` rompe la propiedad: el caso dominante es que `release()` se vuelve un no-op silencioso (lock leak hasta que TTL expira); en el caso patológico de colisión de UUIDs, DEL ejecuta sobre el lock de otro caller |
| INV-CircuitClosedThresholdBound | CircuitBreaker | Para `failureThreshold = K` (random ∈ [1, 10]), tras `K-1` fallos consecutivos el state sigue `CLOSED`; en el K-ésimo fallo transiciona a `OPEN` exactamente | Off-by-one en threshold → breaker se abre antes (UX rota) o después (cascadas no contenidas) |
| INV-CircuitOpenFailFast | CircuitBreaker | En state `OPEN` (con `nextAttemptAt > now`), `execute(fn)` NUNCA invoca `fn` y siempre throws `CircuitOpenError` | Esta es la razón de existir del breaker: cortar la ola de calls a un dependency caído. Si `fn` se ejecuta una sola vez en OPEN, el contrato se rompe |
| INV-CircuitHalfOpenProbeOutcome | CircuitBreaker | En state `HALF_OPEN`, una probe exitosa transiciona a `CLOSED` y resetea `failures = 0`; una probe fallida transiciona de vuelta a `OPEN` | El probe es el único momento donde se decide la salud del dependency; un bug en este flujo deja el breaker oscilando o atrapado |
| INV-RetryBoundedAttempts | withRetry | Para `maxRetries = K` (random ∈ [1, 10]) y `fn` que siempre rechaza, `fn` se invoca exactamente `K+1` veces (1 inicial + K reintentos) antes de propagar el último error | Sin esta cota, un fault transitorio infinito tumba el worker; con cota fuera-de-uno, el SLO se rompe en silencio |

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

## §3 SUT 2 — CircuitBreaker

`apps/worker/src/infra/effect-circuit-breaker.ts` (actual file does not exist — migrated to Effect-TS pattern. State machine `CLOSED → OPEN → HALF_OPEN → CLOSED|OPEN`.

**Responsabilidades**:
- Contar fallos consecutivos en CLOSED y abrir el circuito al alcanzar `failureThreshold`.
- Fail-fast en OPEN sin invocar `fn`.
- Auto-transición OPEN → HALF_OPEN cuando `Date.now() >= nextAttemptAt`.
- Limitar probes concurrentes en HALF_OPEN a `halfOpenMax`.
- Cerrar el circuito tras probe exitosa (success en HALF_OPEN).

**Dependencias**:
- `Date.now()` (wall clock) — testeable con `vi.useFakeTimers()`.
- `logger` (sólo `info` para transiciones).

**No-responsabilidades**:
- Distribuir el estado entre instancias (cada worker tiene su propio breaker — degradación local OK).
- Persistencia del estado tras restart (CLOSED por defecto al arrancar).

## §4 SUT 3 — withRetry

`apps/worker/src/infra/effect-retry.ts` (actual file does not exist — migrated to Effect-TS pattern. Retry exponencial con decorrelated jitter.

**Responsabilidades**:
- Reintentar `fn` hasta `maxRetries` veces (total: `maxRetries+1` invocaciones máx).
- Aplicar decorrelated jitter (AWS-style): `delay = min(maxDelay, randomBetween(baseDelay, lastDelay * 3))`.
- Cancelar via `AbortSignal` durante el sleep.
- Predicate `shouldRetry` para clasificar errores no-recuperables.

**Helper**: `isTransientError(error)` — heurística sobre mensajes (`ECONNREFUSED`, `429`, `502/503/504`, `request timeout`, etc.).

**Dependencias**:
- `randomInt` (`node:crypto`) — jitter crypto-safe.
- `logger` (`warn` para retries).

**No-responsabilidades**:
- Idempotencia del `fn` (caller responsable — ver `idempotency-patterns` skill).
- Persistencia entre restarts.

## §5 Cross-cutting concerns

- **Aislamiento entre SUTs**: los 3 SUTs no se comunican entre sí (zero coupling). Ningún property test debe depender del estado de otro.
- **Composición esperada (no testeada aquí)**: `withRetry` puede envolver `circuit.execute()` en consumidores como `resilient-rpc.ts`; eso vive en `resilient-rpc.test.ts`, no en property infra.
- **Log structured (AGENTS.md `worker.md`)**: todo log debe ser `logger.{level}(action, payload)` con `action` como string corto (`mutex:contention`, `circuit:transition`, `retry:retrying`).

## §6 Test architecture

- **Framework**: Vitest 4.1 con `pool: 'forks'` (AGENTS.md `worker.md`).
- **Property library**: `fast-check` 4.7 (`fc.assert(fc.asyncProperty(...))`).
- **Timers**: `vi.useFakeTimers()` + `vi.advanceTimersByTime` / `advanceTimersByTimeAsync` para CircuitBreaker (Date.now) y withRetry (sleep).
- **Mocks**: módulo-level `vi.mock('../logger.js', ...)` para suprimir IO; SUTs reales sin spy.
- **Anti-patterns aplicados desde commit 1** (cross-grade-up Engram #1019):
  - property-test-no-op-coverage: cada property assertea side-effect observable (`.mock.calls`, return value), no input.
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

## §8 State machine semantics — CircuitBreaker profundo

```
       fail (count >= K)
CLOSED ─────────────────► OPEN
  ▲                         │
  │                         │ Date.now() >= nextAttemptAt
  │ probe success           ▼
  └──────────── HALF_OPEN ◄──┘
                  │
                  │ probe fail
                  ▼
                OPEN
```

**Side-effects por transición**:
- `→ OPEN`: setea `nextAttemptAt = now + resetTimeoutMs`, log `circuit:transition`.
- `→ HALF_OPEN`: resetea `halfOpenAttempts = 0`. Auto-disparada en getter `currentState`.
- `→ CLOSED`: resetea `failures = 0`, `halfOpenAttempts = 0`.

**`halfOpenMax`**: límite de probes concurrentes para no bombardear el dependency en recuperación.

## §9 Backoff + jitter semantics — withRetry profundo

Decorrelated jitter (AWS):
```
delay_n = min(maxDelay, randomBetween(baseDelay, delay_{n-1} * 3))
```

**Por qué decorrelated** vs full jitter o exponencial puro:
- Full jitter (`random(0, baseDelay * 2^n)`): puede colapsar varios reintentos en un instante (thundering herd).
- Exponencial puro (`baseDelay * 2^n`): sincronización perfecta entre clientes que fallaron al mismo tiempo.
- Decorrelated: usa `delay_{n-1}` como cota superior dinámica → progresión suave y desincronizada entre clientes.

**AbortSignal**: cancela el sleep activo; `signal.aborted` se chequea en cada attempt para abortar inmediatamente sin esperar al `setTimeout`.

## §10 Property tests breakdown

| File | INV-X cubiertas | it() blocks | Razón del split |
|------|-----------------|------------:|------------------|
| `player-mutex.property.test.ts` | INV-MutexNXSemantics, INV-MutexNullOnNonOK, INV-MutexTokenIsolation | 3 | 3 invariantes ortogonales sobre el mismo SUT, cada una con arbitrary distinto |
| `circuit-breaker.property.test.ts` | INV-CircuitClosedThresholdBound, INV-CircuitOpenFailFast, INV-CircuitHalfOpenProbeOutcome | 4 | INV-CircuitHalfOpenProbeOutcome SPLIT en 2 it() (success path + failure path) — branch-coverage-property-test-gap aplicado |
| `retry.property.test.ts` | INV-RetryBoundedAttempts | 1 | Una sola invariante profunda sobre la cota; el resto del retry (jitter, abort) tiene example tests suficientes |

Total: 7 INV-X / 8 it() blocks.

## §11 Traceability

### A. Properties → Tests

> Anchored por **nombre del `it()` block** (no línea), drift-resistant — los nombres son estables y matchean 1:1 con `it(...)` titles.

| Propiedad | Archivo | Anchor (`it()` title — match exacto en grep) |
|-----------|---------|----------------------------------------------|
| INV-MutexNXSemantics | `player-mutex.property.test.ts` | `INV-MutexNXSemantics — acquire pasa NX + PX + ttlMs + key + UUID token` |
| INV-MutexNullOnNonOK | `player-mutex.property.test.ts` | `INV-MutexNullOnNonOK — respuesta ≠ "OK" → null + sin eval` |
| INV-MutexTokenIsolation | `player-mutex.property.test.ts` | `INV-MutexTokenIsolation — release usa MISMO token que acquire generó` |
| INV-CircuitClosedThresholdBound | `circuit-breaker.property.test.ts` | `INV-CircuitClosedThresholdBound — K-1 stays CLOSED, K-th opens` |
| INV-CircuitOpenFailFast | `circuit-breaker.property.test.ts` | `INV-CircuitOpenFailFast — OPEN nunca invoca fn (any number of attempts)` |
| INV-CircuitHalfOpenProbeOutcome (success) | `circuit-breaker.property.test.ts` | `INV-CircuitHalfOpenProbeOutcome — probe success → CLOSED` |
| INV-CircuitHalfOpenProbeOutcome (failure) | `circuit-breaker.property.test.ts` | `INV-CircuitHalfOpenProbeOutcome — probe failure → OPEN` |
| INV-RetryBoundedAttempts | `retry.property.test.ts` | `INV-RetryBoundedAttempts — fn invocada exactamente maxRetries+1 en always-fail` |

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
| Q8 | ¿shouldRetry false pero retry sigue? | cubierto por example test (`retry.test.ts`) |
| Q9 | ¿AbortSignal vs sleep activo? | cubierto por example test (`retry.test.ts`) |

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

## §14 Glossary

- **SUT**: System Under Test — el código que el property test verifica.
- **INV-X**: Invariante numerada (X = ID estable) — propiedad universal del SUT.
- **REWRITE-espejo**: sub-pattern P3.X cuando se crea constitución desde cero, copiando estructura de WS-SERVER-CONSTITUTION (#1014).
- **ENRICH**: sub-pattern P3.X cuando se enriquece constitución existente con sección property tests (no aplica aquí).
- **Decorrelated jitter**: algoritmo AWS de retry donde `delay_n = randomBetween(base, delay_{n-1} * 3)`.
- **Compare-and-delete**: idiom Redis para release de lock — DEL ejecuta sólo si el value matchea el token esperado.
- **NX**: flag Redis SET — "set if Not eXist". Garantiza atomic acquisition.
- **PX**: flag Redis SET — TTL en milisegundos.
- **HALF_OPEN**: estado intermedio del breaker donde se permite N probes concurrentes para detectar recuperación.
- **`halfOpenMax`**: tope de probes simultáneos en HALF_OPEN para no DDoS-ear al dependency.
- **`failureThreshold`**: número de fallos consecutivos en CLOSED antes de abrir el circuito.
- **AbortSignal**: API estándar para cancelación cooperativa; el SUT chequea `signal.aborted` y aborta el sleep.
- **`shouldRetry` predicate**: función `(error, attempt) => boolean` para clasificar errores no-recuperables (e.g., revert de contrato).
- **`isTransientError`**: heurística incluida sobre mensajes de error de red/RPC (`ECONNREFUSED`, `429`, `5xx`).
- **Token isolation**: propiedad de que el token usado en `release` es el mismo generado en `acquire` — sin esto, compare-and-delete falla.
- **Mock leak**: anti-pattern donde `mock.calls` acumula entre iteraciones de shrink/numRuns; `mockClear()` como primera línea del property body lo previene.
