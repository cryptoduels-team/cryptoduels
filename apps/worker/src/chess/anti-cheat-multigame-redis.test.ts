/**
 * D1: Anti-cheat scores must be persisted in Redis as the source of truth.
 *
 * Decision: the in-memory Map is read-only cache; Redis (hash) is the
 * authoritative store. All mutations go through Redis so multi-worker
 * deployments share a single score surface.  TTL 30 days.
 *
 * Current code: anti-cheat-multigame.ts uses a per-instance Map exclusively.
 * No Redis calls exist.  These tests compile (module loads) but will FAIL
 * at runtime because the desired Redis integration is absent.
 *
 * Debt: tech-debts-ask → D1 anti-cheat Redis
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Read a source file co-located with this test file. */
function readSource(filename: string): string {
  const modulePath = fileURLToPath(import.meta.url);
  const srcDir = dirname(modulePath);
  return readFileSync(join(srcDir, filename), 'utf-8');
}

// ── D1.1: updateAntiCheatScore persists in Redis ──────────────────────

describe('D1.1 — updateAntiCheatScore persists in Redis', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('D1.1a — source code calls Redis (no Map-only path)', () => {
    const src = readSource('anti-cheat-multigame.ts');

    // The implementation MUST contain Redis method calls (hset, hincrby, set, etc.).
    // Currently it only uses store.set() on a Map — this assertion fails.
    const hasRedisCall = /redis\.(hset|hincrby|hgetall|set|expire|setex)\s*\(/.test(src);
    expect(
      hasRedisCall,
      'updateAntiCheatScore must call Redis.hset/hgetall, not only Map.set',
    ).toBe(true);
  });

  it('D1.1b — key pattern includes the canonical prefix', () => {
    const src = readSource('anti-cheat-multigame.ts');
    const hasKeyPattern = /cryptoduels:anticheat:stats/.test(src);
    expect(hasKeyPattern).toBe(true);
  });

  it('D1.1c — TTL of 30 days (2592000 seconds) is set', () => {
    const src = readSource('anti-cheat-multigame.ts');

    // TTL 30d = 2592000s must appear in the source (via EX, TTL, or setex).
    const hasTTL = /2592000|30\s*\*\s*86400|TTL.*30|ttl.*30/i.test(src);
    expect(hasTTL).toBe(true);
  });
});

// ── D1.2: multi-worker sharing ────────────────────────────────────────

describe('D1.2 — two worker instances share the same Redis score', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('D1.2 — store is NOT a plain Map (Redis-backed)', () => {
    const src = readSource('anti-cheat-multigame.ts');

    // The module must NOT declare `const store = new Map<` as the primary
    // data store.  Redis should be the source of truth.
    const hasMapStore = /new\s+Map<\s*string/.test(src);
    expect(hasMapStore).toBe(false);
  });
});

// ── D1.3: decay on read (persisted) ──────────────────────────────────

describe('D1.3 — getAntiCheatScore applies decay when reading', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // The current Map-only code applies decay on read (DECAY_RATE = 0.95)
  // BUT the decayed value is NOT persisted back to Redis.
  // This test verifies that the module reads AND writes through Redis
  // so decay survives between workers and restarts.
  // Current: decay is computed in-memory and discarded — RED.

  it('D1.3 — decay result is persisted back to Redis (not just computed in-memory)', () => {
    const src = readSource('anti-cheat-multigame.ts');
    const hasReadPersist = /redis\.(hget|hgetall|get)\s*\(/.test(src);
    const hasWritePersist = /redis\.(hset|hsetnx|set|hmset)\s*\(/.test(src);

    // Both read and write of the decayed value must go through Redis.
    expect(hasReadPersist, 'getAntiCheatScore must read from Redis').toBe(true);
    expect(hasWritePersist, 'decay must be persisted back to Redis').toBe(true);
  });
});

// ── D1.4: Redis failure degrades gracefully ──────────────────────────

describe('D1.4 — Redis failure degrades gracefully (frozen scores)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('D1.4 — source code has try/catch around Redis operations', () => {
    const src = readSource('anti-cheat-multigame.ts');

    // The Redis calls must be wrapped in try/catch so that failures don't
    // propagate to callers.  Currently there are zero Redis calls.
    const hasRedisTryCatch = /try\s*\{[\s\S]*?redis\./.test(src);
    expect(hasRedisTryCatch).toBe(true);
  });
});

// ── D1.5: banned always false ────────────────────────────────────────

describe('D1.5 — banned is never auto-ban', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // checkAntiCheatThreshold already returns banned: false.
  // This test verifies the desired invariant holds.

  it('D1.5 — checkAntiCheatThreshold returns banned: false', async () => {
    const mod = await import('./anti-cheat-multigame.js');
    const { checkAntiCheatThreshold } = mod;

    const addr = '0x00000000000000000000000000000000000000ff' as `0x${string}`;
    const result = await checkAntiCheatThreshold(addr);
    expect(result).toHaveProperty('banned');
    expect(result.banned).toBe(false);
  });
});
