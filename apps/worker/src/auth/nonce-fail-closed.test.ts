/**
 * D2: NonceManager must fail-closed — no in-memory Map fallback.
 *
 * Decision: when Redis is null, the NonceManager MUST reject operations.
 * The in-memory Map was a hidden safety valve that bypasses distributed
 * anti-replay guarantees.  In production, auth must fail (not degrade).
 *
 * Current code: nonce.ts falls back to an in-memory Map when Redis is
 * null (generate(), consume(), has() all check `if (this.redis)` then
 * use `this.memory` as fallback).  These tests compile but will FAIL
 * at runtime because the desired fail-closed behavior is absent.
 *
 * Debt: tech-debts-ask → D2 nonce fail-closed
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NonceManager } from './nonce.js';

// ── Helpers ───────────────────────────────────────────────────────────

function readSource(filename: string): string {
  const modulePath = fileURLToPath(import.meta.url);
  const srcDir = dirname(modulePath);
  return readFileSync(join(srcDir, filename), 'utf-8');
}

// ── D2.1: generate fail-closed ────────────────────────────────────────

describe('D2.1 — generate fails when Redis is null', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('D2.1 — generate throws (fail-closed) when Redis is null', async () => {
    const manager = new NonceManager(null);
    await expect(manager.generate()).rejects.toThrow();
  });
});

// ── D2.2: consume fail-closed (proves no cross-instance Map sharing) ──

describe('D2.2 — consume rejects when Redis is null', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('D2.2 — consume of externally-provided nonce returns null (no Map lookup)', async () => {
    const manager = new NonceManager(null);

    // If old code: generate() succeeded via Map fallback, then consume()
    // would check the Map.  New code: consume() returns null when redis is
    // null because there's no Redis to check.
    const resultA = await manager.consume('any-externally-provided-nonce');
    expect(resultA).toBeNull();

    // Same for has(): should NOT fall back to Map.
    expect(await manager.has('any-externally-provided-nonce')).toBe(false);
  });
});

// ── D2.3: happy path with Redis (regression guard) ──────────────────

describe('D2.3 — happy path with Redis: generate → consume works once', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('D2.3a — generate then consume succeeds once; second consume returns null', async () => {
    const redis = {
      set: vi.fn().mockResolvedValue('OK'),
      getdel: vi.fn(),
      exists: vi.fn().mockResolvedValue(0),
    } as unknown as import('ioredis').Redis;

    const manager = new NonceManager(redis);
    const nonce = await manager.generate();
    expect(nonce).toBeDefined();

    vi.mocked(redis.getdel).mockResolvedValueOnce('1');
    expect(await manager.consume(nonce)).toBe('1');

    vi.mocked(redis.getdel).mockResolvedValueOnce(null);
    expect(await manager.consume(nonce)).toBeNull();
  });

  it('D2.3b — GETDEL atomic: two consumers cannot both get the nonce', async () => {
    const redis = {
      set: vi.fn().mockResolvedValue('OK'),
      getdel: vi.fn(),
      exists: vi.fn().mockResolvedValue(0),
    } as unknown as import('ioredis').Redis;

    const manager = new NonceManager(redis);
    await manager.generate();

    vi.mocked(redis.getdel).mockResolvedValueOnce('1');
    expect(await manager.consume('test-nonce')).toBe('1');

    vi.mocked(redis.getdel).mockResolvedValueOnce(null);
    expect(await manager.consume('test-nonce')).toBeNull();
  });
});

// ── D2.4: no in-memory Map state ─────────────────────────────────────

describe('D2.4 — NonceManager does NOT keep in-memory nonce state', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('D2.4a — source code has NO in-memory Map fallback for nonces', () => {
    const src = readSource('nonce.ts');
    const hasMemoryMap = /memory\s*=\s*new\s+Map/.test(src);
    expect(hasMemoryMap, 'NonceManager must not keep an in-memory Map fallback').toBe(false);
  });

  // D2.4b: size should reflect zero when there's no Redis and no Map.
  // If the Map fallback exists (D2.4a not fixed), size grows after generate().
  // After D2.4a fix, size is always 0 because no local state.
  // This test passes when D2.4a is fixed, and FAILS when the Map exists.
  // We invert: test that size === 0 means NO Map fallback.
  it('D2.4b — size stays 0 after generate attempt (no Map growing)', async () => {
    const manager = new NonceManager(null);

    // If Map exists, generate() adds an entry and size > 0.
    // If no Map (D2.4a fixed), generate() either throws or doesn't store.
    // Either way, size should be 0.
    // But we need to distinguish: if generate throws (D2.1), size=0 is correct.
    // If generate succeeds (old code), size should NOT be 0 if Map exists.
    // Test: call generate, check size. If size > 0, the Map fallback exists.
    try {
      await manager.generate();
      // If we reached here, generate succeeded (old code with Map fallback).
      // Check if size grew — if so, Map fallback is active.
      expect(manager.size).toBe(0); // Will fail if Map has entries.
    } catch {
      // generate threw (desired behavior).  size must still be 0.
      expect(manager.size).toBe(0);
    }
  });
});
