# Library Choice — cockatiel vs opossum (2026)

Ambas son válidas en 2026. Default para CryptoDuels worker: **cockatiel** (composición unificada de policies via `wrap()`, soporte AbortSignal nativo en políticas, TypeScript-first).

## Comparativa

| Criterio | cockatiel | opossum |
|---|---|---|
| Patrones unificados (CB + retry + bulkhead + timeout + fallback) | ✓ via `wrap()` | Solo CB + caching, requiere componer manualmente |
| TypeScript-first | ✓ | Buena, pero JS-primero |
| Abort cooperativo + agresivo | ✓ `TimeoutStrategy.{Cooperative, Aggressive}` | Solo `autoRenewAbortController` |
| Métricas Prometheus out-of-box | Manual via events | ✓ `opossum-prometheus` |
| Estado serializable | ✓ `toJSON()` + `initialState` | No nativo |
| Madurez / adopción | Alta (TS) | Muy alta (Node Foundation) |
| Última mayor | **3.2.1** npm; **4.0.0** en GitHub master (Node ≥22, ESM-only, policies como funciones libres — no publicado en npm aún, confirmado may 2026) | 9.0 (jun 2025) — Node 20+, WHATWG Fetch |

**Cuándo opossum**:
- Stack ya tiene Prometheus → `opossum-prometheus` plug-and-play
- Solo necesitás CB sin las demás policies
- Equipo más cómodo con event-emitter API que con composición funcional

**Para CryptoDuels worker** (composición pesada de policies sobre RPC + Redis + WS), cockatiel sigue ganando por la API `wrap()` que mantiene el orden CB → bulkhead → retry → timeout en una sola línea.

## Snippet opossum equivalente

Para reference, el código opossum equivalente al patrón cockatiel del SKILL:

```typescript
import CircuitBreaker from 'opossum';

async function rpcCall(signal: AbortSignal) {
  return publicClient.getBlockNumber({ signal });
}

const breaker = new CircuitBreaker(rpcCall, {
  timeout: 10_000,
  errorThresholdPercentage: 50,
  resetTimeout: 30_000,
  volumeThreshold: 5,           // cockatiel = SamplingBreaker.minimumRps
  rollingCountTimeout: 30_000,
  rollingCountBuckets: 10,
  autoRenewAbortController: true,
  name: 'RoninRPC',
});

breaker.fallback(() => cachedBlockNumber);
breaker.on('open', () => log.warn({ event: 'circuit_open', target: 'ronin-rpc' }));
breaker.on('halfOpen', () => log.info({ event: 'circuit_half_open' }));

const block = await breaker.fire(breaker.getSignal());
```

## Migración cockatiel 3.x → 4.x (cuando salga en npm)

Cockatiel 4.0.0 está en GitHub master (Node ≥22, ESM-only) pero **aún no publicado en npm** (latest = 3.2.1, confirmado may 2026). El worker ya cumple ambos requisitos (Node 22/24 LTS + ESM). Cambios breaking:

1. **API**: policies pasan de métodos estáticos a funciones libres — `circuitBreaker(handleAll, { ... })` ya es el patrón actual desde v3; la migración no afecta proyectos que ya usan la API funcional.
2. **Backoff factories**: `ExponentialBackoff` ahora separa factory de instancia; `duration` es property (no método). Revisar si se accede a `.duration()` directamente (poco común en uso normal vía `wrap()`).
3. **AbortSignal**: `CancellationToken` eliminado completamente (ya deprecado en 3.x). Migrar a `context.signal`.
4. **ESM**: si el worker usa `require()` en algún path, revisar antes de actualizar.

Acción: monitorear https://www.npmjs.com/package/cockatiel — migrar en PR aislado con tests de regresión en retry + breaker.

## Migración cockatiel → opossum

Si necesitás migrar (típicamente por Prometheus o adopción del equipo):

1. **CB**: `circuitBreaker(handleAll, { breaker: new ConsecutiveBreaker(5) })` → `new CircuitBreaker(fn, { errorThresholdPercentage: 100, volumeThreshold: 5 })`
2. **Retry**: opossum no tiene retry built-in — usar `axios-retry`, `p-retry` o implementar manualmente con `ExponentialBackoff` propio
3. **Bulkhead**: opossum no tiene bulkhead — usar `p-limit` o `bottleneck`
4. **Timeout**: nativo en opossum (`timeout: 10_000`)
5. **Fallback**: `breaker.fallback(fn)` (más limpio que cockatiel)

Si terminás necesitando 3 librerías (opossum + p-limit + p-retry), volvé a cockatiel.

## Lifecycle events comparados

| Evento | cockatiel | opossum |
|---|---|---|
| Open | `breaker.onBreak(reason => …)` | `breaker.on('open', () => …)` |
| Close | `breaker.onReset(() => …)` | `breaker.on('close', () => …)` |
| Half-open | `breaker.onHalfOpen(() => …)` | `breaker.on('halfOpen', () => …)` |
| Success | implícito (retorno) | `breaker.on('success', result => …)` |
| Failure | wrap en try/catch | `breaker.on('failure', err => …)` |
| Timeout | `policy.onTimeout(() => …)` | `breaker.on('timeout', () => …)` |
| Reject (CB open) | `BrokenCircuitError` thrown | `breaker.on('reject', () => …)` |

Para observabilidad (`monitoring-observability` skill), opossum es más rico en eventos out-of-box; con cockatiel hay que instrumentar manualmente o envolver en wrappers.
