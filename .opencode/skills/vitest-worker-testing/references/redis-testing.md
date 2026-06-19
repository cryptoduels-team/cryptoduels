# Redis Integration Testing — Vitest + Worker

Patterns para testear código que toca Redis en el worker CryptoDuels (matchmaking queues, nonce management, rate limiting, player state).

## Decisión: ioredis-mock vs testcontainers

| Contexto | Estrategia | Por qué |
|---|---|---|
| CI (GitHub Actions free tier) | `ioredis-mock` | Rápido, sin dependencia Docker, free tier friendly |
| Tests locales de integración | Real Redis (Docker o nativo via `testcontainers`) | Captura bugs de atomicidad Lua y race conditions |
| Interacción con `pool: 'forks'` | Cada forked process tiene su mock/conexión propia | `keyPrefix` previene colisión cross-process |

Tag convention:
```typescript
// Unit tests (ioredis-mock, siempre corren)
describe('matchmaking queue', { tag: ['unit'] }, () => { /* ... */ });

// Integration tests (real Redis, skip en CI sin Docker)
describe('matchmaking queue (real Redis)', { tag: ['integration'] }, () => { /* ... */ });
```

```bash
npx vitest --pool=forks                          # all tests (unit only by default)
npx vitest --pool=forks --tags integration       # local: include real Redis tests
```

## Option A — `ioredis-mock` para unit tests

API-compatible drop-in para `ioredis`. No external dependency, in-process, fast.

```bash
pnpm add -D ioredis-mock
```

```typescript
import Redis from 'ioredis-mock';

function createTestRedis(keyPrefix: string) {
  return new Redis({ keyPrefix }); // isolated namespace per test
}
```

**Limitaciones**:
- No real Lua atomicity guarantees
- No true concurrency race conditions (single-threaded JS event loop)
- Algunos comandos difieren en edge cases (`WATCH`/`MULTI`)
- **No emite el evento `ready`** — workaround: usa `vi.mock` con `on: vi.fn().mockImplementation((event, cb) => { if (event === 'ready') cb(); })`

Bueno para business logic, NO para verificar fixes de race conditions. Ese tipo de bugs solo aparecen contra Redis real.

### Mockeando ioredis Cluster con `vi.hoisted`

Si el worker usa `Cluster` (no estándar en MVP CryptoDuels — single instance es suficiente), mockear con `vi.hoisted`:

```typescript
const mocks = vi.hoisted(() => ({
  redisCluster: vi.fn().mockImplementation(() => ({
    set: vi.fn(),
    get: vi.fn(),
    on: vi.fn().mockImplementation(function (event, cb) {
      if (event === 'ready') cb();
      return this;
    }),
  })),
}));

vi.mock('ioredis', async (importOriginal) => {
  const actual = await importOriginal<typeof import('ioredis')>();
  return { ...actual, Cluster: mocks.redisCluster }; // ...actual obligatorio en Vitest 4
});
```

## Option B — Real Redis via `testcontainers` (integration)

Captura race conditions, atomicidad Lua y edge cases de pipeline que mocks pierden.

```bash
pnpm add -D testcontainers @testcontainers/redis
```

```typescript
import { RedisContainer, type StartedRedisContainer } from '@testcontainers/redis';
import Redis from 'ioredis';

let container: StartedRedisContainer;
let redis: Redis;

beforeAll(async () => {
  container = await new RedisContainer().start();
  redis = new Redis(container.getConnectionUrl());
}, 30_000); // container startup tarda

afterAll(async () => {
  await redis.quit();
  await container.stop();
});
```

### Vitest `globalSetup` + `provide`/`inject` para containers compartidos

Vitest corre `globalSetup` en un contexto distinto del de los tests. Para compartir un container Redis entre archivos (caro arrancarlo por archivo), usa el mecanismo `provide`/`inject`:

```typescript
// vitest.global-setup.ts
import { RedisContainer } from '@testcontainers/redis';

export default async function ({ provide }: { provide: (key: string, value: unknown) => void }) {
  const container = await new RedisContainer().start();
  provide('redisUrl', container.getConnectionUrl());
  return async () => container.stop(); // teardown
}
```

```typescript
// test/setup.ts
import { inject } from 'vitest';
const redisUrl = inject('redisUrl' as never); // serializable (string), NO objetos complejos
```

**Gotcha**: solo datos **serializables** pueden cruzar el boundary `provide`/`inject`. Pasa la URL, no la instancia del container.

**Vitest + parallelism**: con varios test files corriendo en paralelo (default forks), un `beforeAll` que dropea tablas o flushea Redis puede impactar otro suite todavía corriendo. Usa `keyPrefix` único por test (ver §Setup Pattern).

## Setup Pattern: Isolated State Per Test

**Crítico**: cada test obtiene un `keyPrefix` único para prevenir cross-test contamination.

```typescript
import { randomUUID } from 'node:crypto';

let redis: Redis;
let keyPrefix: string;

beforeEach(() => {
  keyPrefix = `test:${randomUUID().slice(0, 8)}:`;
  redis = createTestRedis(keyPrefix); // o new Redis({ ...baseOpts, keyPrefix })
});

afterEach(async () => {
  // Flush solo las keys de este test (safe con keyPrefix)
  const keys = await redis.keys(`${keyPrefix}*`);
  if (keys.length > 0) await redis.del(...keys);
  await redis.quit();
});
```

**Patrón Vitest 4.1 file-scoped fixtures** — más limpio que `beforeEach`:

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
