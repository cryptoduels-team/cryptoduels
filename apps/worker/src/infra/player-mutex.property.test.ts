/**
 * Property-based invariants for PlayerMutex — §1 of `docs/INFRA-CONSTITUTION.md`.
 * fast-check 4.7. 3 INV-X / 3 it() blocks.
 */

import type { Redis } from 'ioredis';
import fc from 'fast-check';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlayerMutex } from './player-mutex.js';

vi.mock('../logger.js', () => ({
  logger: { debug: vi.fn(), error: vi.fn() },
}));

// ─── Helpers ──────────────────────────────────────────────────────────────

/** 20-byte hex from a numeric seed — collision-free address domain (skip 0x000…). */
function addressFromSeed(n: number): `0x${string}` {
  // n+1 ensures we never produce the zero address sentinel (arbitrary bootstrap collision guard).
  return `0x${(n + 1).toString(16).padStart(40, '0')}` as `0x${string}`;
}

interface MockRedis {
  set: ReturnType<typeof vi.fn>;
  eval: ReturnType<typeof vi.fn>;
}

function makeMockRedis(): MockRedis {
  return {
    set: vi.fn().mockResolvedValue('OK'),
    eval: vi.fn().mockResolvedValue(1),
  };
}

/** Cast helper — SUT only consumes `set` and `eval` from Redis. */
function asRedis(r: MockRedis): Redis {
  return r as unknown as Redis;
}

const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

describe('PlayerMutex · property-based invariants', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ─── INV-MutexNXSemantics ───────────────────────────────────────────────
  //
  // Toda llamada a acquire(addr) invoca redis.set con flags 'NX' + 'PX' + ttlMs configurado,
  // key `lock:player:{addr}` y token UUID generado.
  //
  // Why it matters: sin NX, dos workers podrían sobreescribir el lock; sin PX/TTL,
  // un crash deja el lock eterno bloqueando reconexión del mismo wallet.

  it('INV-MutexNXSemantics — acquire pasa NX + PX + ttlMs + key + UUID token', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 100 }),
        // ttlMs ∈ [1s, 60s] — rango realista del proyecto.
        fc.integer({ min: 1_000, max: 60_000 }),
        async (addrSeed, ttlMs) => {
          const redis = makeMockRedis();
          const mutex = new PlayerMutex(asRedis(redis), ttlMs);
          const addr = addressFromSeed(addrSeed);

          await mutex.acquire(addr);

          // Sanity: SUT exercised — set was called exactly once.
          expect(redis.set).toHaveBeenCalledOnce();

          // Invariant: args structure exact.
          const args = redis.set.mock.calls[0] as unknown as readonly [
            string,
            string,
            string,
            number,
            string,
          ];
          const [key, token, pxFlag, ttl, nxFlag] = args;

          expect(key).toBe(`lock:player:${addr}`);
          expect(token).toMatch(UUID_V4_PATTERN);
          expect(pxFlag).toBe('PX');
          expect(ttl).toBe(ttlMs);
          expect(nxFlag).toBe('NX');
        },
      ),
      { numRuns: 25 },
    );
  });

  // ─── INV-MutexNullOnNonOK ──────────────────────────────────────────────
  //
  // Cualquier respuesta ≠ 'OK' de redis.set (null, undefined, false, otro string)
  // → acquire retorna null y NO invoca redis.eval.
  //
  // Why it matters: si una respuesta ambigua se interpretara como éxito,
  // el lock sería ilusorio y dos clientes podrían ejecutar código crítico simultáneamente.

  it('INV-MutexNullOnNonOK — respuesta ≠ "OK" → null + sin eval', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 100 }),
        // Pool exhaustivo de respuestas non-OK que ioredis podría devolver.
        // Nota: omitimos `fc.string().filter(s => s !== 'OK')` — los constants
        // explícitos cubren los valores no-string + 'NOT-OK', y filter rechaza
        // 'OK' en cada iteración del shrink (overhead innecesario).
        fc.oneof(
          fc.constant(null),
          fc.constant(undefined),
          fc.constant(false),
          fc.constant(0),
          fc.constant(''),
          fc.constant('NOT-OK'),
          fc.constant('FAIL'),
        ),
        async (addrSeed, nonOkResponse) => {
          const redis = makeMockRedis();
          redis.set.mockResolvedValueOnce(nonOkResponse);
          const mutex = new PlayerMutex(asRedis(redis));
          const addr = addressFromSeed(addrSeed);

          const release = await mutex.acquire(addr);

          // Sanity: set was actually called (rules out arbitrary that never reached redis).
          expect(redis.set).toHaveBeenCalledOnce();

          // Invariant 1: returns null on any non-OK response.
          expect(release).toBeNull();

          // Invariant 2: eval never invoked — when SUT returns null on non-OK, the release
          // closure is never CONSTRUCTED (acquire returns null directly), so the closure
          // that invokes eval doesn't exist to be called.
          expect(redis.eval).not.toHaveBeenCalled();
        },
      ),
      { numRuns: 25 },
    );
  });

  // ─── INV-MutexTokenIsolation ──────────────────────────────────────────
  //
  // El token pasado a redis.eval durante release() es exactamente el generado en
  // el acquire correspondiente — no un valor regenerado, no un valor de otro acquire.
  //
  // Why it matters: compare-and-delete depende de eso; un refactor que use
  // randomUUID() dentro de release rompe la propiedad y deja DEL ejecutándose
  // sobre locks de OTROS callers que regeneraron el lock entre medias.

  it('INV-MutexTokenIsolation — release usa MISMO token que acquire generó', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 100 }),
        async (addrSeed) => {
          const redis = makeMockRedis();
          const mutex = new PlayerMutex(asRedis(redis));
          const addr = addressFromSeed(addrSeed);

          const release = await mutex.acquire(addr);
          // Sanity: release returned non-null (set returned 'OK').
          expect(release).not.toBeNull();

          // Capture token from acquire's set call BEFORE invoking release.
          const setArgs = redis.set.mock.calls[0] as unknown as readonly [string, string, ...unknown[]];
          const acquireToken = setArgs[1];

          // biome-ignore lint/style/noNonNullAssertion: verified non-null by prior expect
          await release!();

          // Invariant 1: eval invoked exactly once.
          expect(redis.eval).toHaveBeenCalledOnce();

          // Invariant 2: eval received the SAME token + key passed to acquire.
          const evalArgs = redis.eval.mock.calls[0] as unknown as readonly [
            string,
            number,
            string,
            string,
          ];
          const [script, _keyCount, evalKey, evalToken] = evalArgs;
          // Stricter than `toContain('redis.call')`: detect refactors that swap
          // GET↔DEL or replace one of the two operations with something else.
          expect(script).toContain('GET');
          expect(script).toContain('DEL');
          expect(evalKey).toBe(`lock:player:${addr}`);
          expect(evalToken).toBe(acquireToken);
        },
      ),
      { numRuns: 25 },
    );
  });
});
