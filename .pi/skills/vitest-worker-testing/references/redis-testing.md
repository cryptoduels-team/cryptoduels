# Redis Integration Testing — Vitest + Worker

Patterns para testear código que toca Redis en el worker CryptoDuels (matchmaking queues, nonce management, rate limiting, player state).

## Decisión: doble inyectado vs Redis real (no hay tercera opción)

| Tier | Estrategia | Por qué |
|---|---|---|
| Unit (`*.test.ts`) | doble inyectado por DI (`test-support/mock-redis-*.ts`) | sin dependencia externa, rápido; modela forma de comando y ramas de error |
| Wire (`*.wire.test.ts`) | Redis real: Memurai local / service container en CI, DB 15, `maxWorkers: 1`, `isolate: true` | atomicidad Lua, `ZPOPMIN`, `EXPIRE`, pub/sub, concurrencia — lo que ningún doble reproduce |
| `ioredis-mock` | **prohibido** | reimplementa semántica de Redis; el fake de 1 483 líneas del repo es exactamente el incidente que esta regla evita (`docs/testing/TESTING-GUIDELINES.md` §3) |

```bash
pnpm wire:redis start                          # Memurai local (no Docker)
pnpm --filter worker test:integration          # todos los *.wire.test.ts
pnpm --filter worker test:wire                 # misma familia, la que corre CI
pnpm wire:redis stop
```

Sin `REDIS_URL` alcanzable, cada archivo wire se skipea solo (probe TCP top-level): el comando sigue siendo seguro en una máquina sin Redis. En CI, un wire tier que no corre falla (`scripts/assert-wire-tier-ran.mjs`).

## Option A — doble inyectado para unit tests

No se mockea el módulo `ioredis`. Se inyecta un doble que implementa la superficie que el código usa (`set`, `get`, `zadd`, `zpopmin`, `multi`, `eval`, ...) y que vive en `apps/worker/test-support/`, fuera de `src/` (los dobles dentro de `src/` se miden como producción y hundieron 5 puntos de coverage durante seis semanas, #1602).

```typescript
import { MockRedisStore } from '../../test-support/mock-redis-store.js'; // estado real, comandos simulados

function buildQueue() {
  return new MatchmakingQueue(new MockRedisStore(), { keyPrefix: 'test:' });
}
```

**Limitaciones** (por eso existe el tier wire):
- No hay atomicidad Lua real ni garantías de concurrencia.
- `WATCH`/`MULTI` y edge cases de pipeline difieren.
- No emite eventos de conexión (`ready`, `reconnecting`).

Bueno para lógica de negocio y ramas de error, **nunca** para afirmar que un fix de race condition funciona. Ese bug solo aparece contra Redis real.

> Si el doble empieza a crecer para "parecerse más a Redis", esa señal dice que el test va en el tier wire — no que el doble necesita otra feature.

## Option B — Redis real (la ruta del repo)

Memurai local o el service container de CI, siempre DB 15 y `maxWorkers: 1` (`apps/worker/vitest.integration.config.ts`). El cliente es `ioredis` real; no hay container que arrancar desde el test.

```typescript
import Redis from 'ioredis';

function createTestRedis(keyPrefix: string): Redis {
  return new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
    db: 15,
    keyPrefix,
  });
}
```

### `provide`/`inject` si algún día hay un server compartido

Vitest corre `globalSetup` en un contexto distinto del de los tests. Para compartir la URL de Redis entre archivos, usa `provide`/`inject` con **strings**, nunca instancias:

```typescript
// vitest.global-setup.ts
export default async function ({ provide }: { provide: (key: string, value: unknown) => void }) {
  provide('redisUrl', process.env.REDIS_URL ?? 'redis://localhost:6379');
}
```

```typescript
// test/setup.ts
import { inject } from 'vitest';
const redisUrl = inject('redisUrl' as never); // serializable (string), NO objetos complejos
```

**Gotcha**: solo datos **serializables** cruzan el boundary `provide`/`inject`.

**Vitest + parallelism**: con varios test files en paralelo, un `beforeAll` que flushea Redis afecta a otras suites que siguen corriendo. Por eso el wire tier usa `maxWorkers: 1` y `keyPrefix` único por test (ver §Setup Pattern). Un `testcontainers` montado a mano no es la ruta del repo: duplica lo que Memurai/CI ya dan y agrega Docker al pipeline.

## Setup Pattern: Isolated State Per Test

**Crítico**: cada test obtiene un `keyPrefix` único para prevenir cross-test contamination.

```typescript
import { randomUUID } from 'node:crypto';

let redis: Redis;
let keyPrefix: string;

beforeEach(() => {
  keyPrefix = `test:${randomUUID().slice(0, 8)}:`;
  redis = createTestRedis(keyPrefix); // definido en Option B
});

afterEach(async () => {
  // Flush solo las keys de este test (safe con keyPrefix)
  const keys = await redis.keys(`${keyPrefix}*`);
  if (keys.length > 0) await redis.del(...keys);
  await redis.quit();
});
```

**Patrón file-scoped fixtures** — más limpio que `beforeEach`:

```typescript
import { test as baseTest } from 'vitest';
import { randomUUID } from 'node:crypto';

const test = baseTest.extend('redis', { scope: 'file' }, async ({}, { onCleanup }) => {
  const keyPrefix = `test:${randomUUID().slice(0, 8)}:`;
  const redis = new Redis({ keyPrefix });
  onCleanup(async () => { await redis.flushdb(); await redis.quit(); });
  return redis;
});

test('joins queue', async ({ redis }) => { /* ... */ });
```

## Testing Matchmaking Queues

Matchmaking usa sorted set (o list) donde players esperan, y un Lua script extrae atómicamente un par cuando hay 2+ players en la misma tier queue.

```typescript
it('atomically pairs two players from the queue', async () => {
  const queue = new MatchmakingQueue(redis, { keyPrefix });

  await queue.join('player-A', { tier: '5usdc', joinedAt: Date.now() });
  await queue.join('player-B', { tier: '5usdc', joinedAt: Date.now() });

  // Extract pair — Lua script ejecuta ZPOPMIN x2 atómicamente
  const pair = await queue.tryMatch('5usdc');

  expect(pair).not.toBeNull();
  expect(pair!.players).toHaveLength(2);
  expect(pair!.players).toContain('player-A');
  expect(pair!.players).toContain('player-B');

  expect(await queue.size('5usdc')).toBe(0);
});

it('does not match when only one player in queue', async () => {
  const queue = new MatchmakingQueue(redis, { keyPrefix });
  await queue.join('player-A', { tier: '5usdc', joinedAt: Date.now() });

  const pair = await queue.tryMatch('5usdc');
  expect(pair).toBeNull();
});
```

## Testing Nonce Management

El operator envía transacciones con nonces secuenciales. Sends concurrentes NO deben producir gaps ni duplicados.

```typescript
it('assigns sequential nonces under concurrent sends', async () => {
  const nonceManager = new NonceManager(redis, { keyPrefix, startNonce: 42 });

  const nonces = await Promise.all(
    Array.from({ length: 5 }, () => nonceManager.acquireNonce()),
  );

  const sorted = [...nonces].sort((a, b) => a - b);
  expect(sorted).toEqual([42, 43, 44, 45, 46]);

  const next = await nonceManager.acquireNonce();
  expect(next).toBe(47);
});

it('reclaims nonce on failed transaction', async () => {
  const nonceManager = new NonceManager(redis, { keyPrefix, startNonce: 10 });

  const nonce = await nonceManager.acquireNonce();
  expect(nonce).toBe(10);

  await nonceManager.releaseNonce(nonce); // tx fallida
  const retried = await nonceManager.acquireNonce();
  expect(retried).toBe(10); // reusado, no 11
});
```

## Testing Rate Limiting

Sliding window o token bucket backed by Redis.

```typescript
it('allows N messages then rejects the (N+1)th', async () => {
  const limiter = new RateLimiter(redis, { keyPrefix, maxRequests: 10, windowMs: 60_000 });
  const playerId = 'player-X';

  for (let i = 0; i < 10; i++) {
    expect((await limiter.check(playerId)).allowed).toBe(true);
  }

  const rejected = await limiter.check(playerId);
  expect(rejected.allowed).toBe(false);
  expect(rejected.retryAfterMs).toBeGreaterThan(0);
});

it('resets after window expires', async () => {
  vi.useFakeTimers();
  const limiter = new RateLimiter(redis, { keyPrefix, maxRequests: 1, windowMs: 60_000 });

  await limiter.check('player-Y');
  expect((await limiter.check('player-Y')).allowed).toBe(false);

  await vi.advanceTimersByTimeAsync(60_001);
  expect((await limiter.check('player-Y')).allowed).toBe(true);

  vi.useRealTimers();
});
```

## Anti-Pattern: Shared Redis State Between Tests

```typescript
// BAD — tests dependen de orden de ejecución, flaky en paralelo
const redis = new Redis(); // shared across all tests in file

describe('queue tests', () => {
  it('test A adds to queue', async () => { /* ... */ });
  it('test B reads from queue — FAILS if A didn\'t run first', async () => { /* ... */ });
});

// GOOD — cada test tiene estado aislado via keyPrefix único
beforeEach(() => { keyPrefix = `test:${randomUUID().slice(0, 8)}:`; });
```
