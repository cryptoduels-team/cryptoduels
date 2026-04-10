/**
 * RedisCheckpointStore unit tests — Redis-backed checkpoint with SET-if-greater Lua script.
 *
 * Mocks Redis entirely (no real connection).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RedisCheckpointStore } from './checkpoint-store.js';

// ── Mocks ──────────────────────────────────────────────────────────────

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

function createMockRedis() {
  return {
    get: vi.fn(),
    eval: vi.fn(),
  };
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('RedisCheckpointStore', () => {
  let redis: ReturnType<typeof createMockRedis>;
  let store: RedisCheckpointStore;

  beforeEach(() => {
    redis = createMockRedis();
    store = new RedisCheckpointStore(redis as unknown as import('ioredis').default);
  });

  it('getLastProcessedBlock returns 0n when Redis returns null', async () => {
    redis.get.mockResolvedValue(null);

    const block = await store.getLastProcessedBlock();

    expect(block).toBe(0n);
    expect(redis.get).toHaveBeenCalledWith('worker:lastProcessedBlock');
  });

  it('getLastProcessedBlock returns stored BigInt value', async () => {
    redis.get.mockResolvedValue('12345678');

    const block = await store.getLastProcessedBlock();

    expect(block).toBe(12345678n);
  });

  it('setLastProcessedBlock calls eval with Lua script and block.toString()', async () => {
    redis.eval.mockResolvedValue(1);

    await store.setLastProcessedBlock(99999n);

    expect(redis.eval).toHaveBeenCalledTimes(1);
    const [script, numKeys, key, value] = redis.eval.mock.calls[0];
    expect(typeof script).toBe('string');
    expect(script).toContain('tonumber(ARGV[1]) > tonumber(current)');
    expect(numKeys).toBe(1);
    expect(key).toBe('worker:lastProcessedBlock');
    expect(value).toBe('99999');
  });

  it('SET-if-greater: verify eval is called with correct args (KEYS[1], ARGV[1])', async () => {
    redis.eval.mockResolvedValue(0);

    await store.setLastProcessedBlock(500n);

    const [script, numKeys, key, value] = redis.eval.mock.calls[0];
    // KEYS[1] = checkpoint key, ARGV[1] = block as string
    expect(key).toBe('worker:lastProcessedBlock');
    expect(value).toBe('500');
    expect(numKeys).toBe(1);
    // Lua script uses GET/SET pattern
    expect(script).toContain("redis.call('GET', KEYS[1])");
    expect(script).toContain("redis.call('SET', KEYS[1], ARGV[1])");
  });
});
