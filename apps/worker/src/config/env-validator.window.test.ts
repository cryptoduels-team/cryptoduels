/**
 * env — dynamic rating window (MM_WIDEN_RATE / MM_WIDEN_CAP).
 *
 * Pins the schema defaults (RATE 2 pts/s, CAP 300), the kill-switch value
 * (CAP 0 is a VALID value — it selects pure FIFO, it is not a parse error),
 * the min-0 bound, and the side-effect-free env reader the
 * `RedisMatchmakingQueue` constructor uses for its defaults.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const BASE_ENV: Record<string, string> = {
  RONIN_RPC_URL: 'https://test-rpc.example.com',
  OPERATOR_PRIVATE_KEY: `0x${'ab'.repeat(32)}`,
  VAULT_ADDRESS: `0x${'11'.repeat(20)}`,
  USDC_ADDRESS: `0x${'22'.repeat(20)}`,
  VRF_ADDRESS: `0x${'33'.repeat(20)}`,
};

function setEnv(overrides: Record<string, string | undefined> = {}): void {
  for (const [key, value] of Object.entries({ ...BASE_ENV, ...overrides })) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

describe('env — matchmaking rating window', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
    vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit called');
    }) as never);
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it('defaults: MM_WIDEN_RATE=2, MM_WIDEN_CAP=300', async () => {
    setEnv({ MM_WIDEN_RATE: undefined, MM_WIDEN_CAP: undefined });
    const mod = await import('./env-validator.js');
    expect(mod.config.mmWidenRate).toBe(2);
    expect(mod.config.mmWidenCap).toBe(300);
  });

  it('honours explicit values', async () => {
    setEnv({ MM_WIDEN_RATE: '5', MM_WIDEN_CAP: '150' });
    const mod = await import('./env-validator.js');
    expect(mod.config.mmWidenRate).toBe(5);
    expect(mod.config.mmWidenCap).toBe(150);
  });

  it('accepts MM_WIDEN_CAP=0 — the kill switch is a valid value, not a parse error', async () => {
    setEnv({ MM_WIDEN_CAP: '0' });
    const mod = await import('./env-validator.js');
    expect(mod.config.mmWidenCap).toBe(0);
  });

  it('refuses a negative MM_WIDEN_CAP', async () => {
    setEnv({ MM_WIDEN_CAP: '-1' });
    await expect(import('./env-validator.js')).rejects.toThrow('process.exit called');
  });

  it('refuses a fractional MM_WIDEN_RATE', async () => {
    setEnv({ MM_WIDEN_RATE: '2.5' });
    await expect(import('./env-validator.js')).rejects.toThrow('process.exit called');
  });

  describe('matchmaking-window reader (queue defaults)', () => {
    it('returns the schema defaults when the env is empty', async () => {
      const { MM_WIDEN_CAP_DEFAULT, MM_WIDEN_RATE_DEFAULT, readMatchmakingWindowEnv } =
        await import('./matchmaking-window.js');
      expect(MM_WIDEN_RATE_DEFAULT).toBe(2);
      expect(MM_WIDEN_CAP_DEFAULT).toBe(300);
      expect(readMatchmakingWindowEnv({})).toEqual({ widenRate: 2, widenCap: 300 });
    });

    it('reads overrides, strips quotes, and falls back on empty values', async () => {
      const { readMatchmakingWindowEnv } = await import('./matchmaking-window.js');
      expect(
        readMatchmakingWindowEnv({
          MM_WIDEN_RATE: ' 5 ',
          MM_WIDEN_CAP: "'0'",
        } as NodeJS.ProcessEnv),
      ).toEqual({ widenRate: 5, widenCap: 0 });
      expect(readMatchmakingWindowEnv({ MM_WIDEN_RATE: '' } as NodeJS.ProcessEnv)).toEqual({
        widenRate: 2,
        widenCap: 300,
      });
    });
  });
});
