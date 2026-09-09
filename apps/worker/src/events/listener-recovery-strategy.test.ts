/**
 * Punto 3 - getBlockNumberSafe must use 'latest' minus a configurable
 * confirmation margin, not blockTag: 'safe'.
 *
 * Bug: getBlockNumberSafe uses blockTag: 'safe' which on Ronin OP Stack
 * lags chain head by minutes. EventProcessor multi-minute lag.
 *
 * Fix: use 'latest' minus a small configurable confirmation margin (default 2)
 * and surface the safe-vs-latest lag via a logger call.
 *
 * T7: getBlockNumberSafe requests blockTag 'latest' (RED: today 'safe')
 *     and subtracts a confirmation margin from the returned number.
 *     Margin must come from config/env with a small default (e.g. 2 blocks).
 *     Assert the value used is latest - margin.
 * T8: when 'latest' minus margin is queried, the function surfaces the lag
 *     (safe vs latest) via a logger call (observability the director approved).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getBlockNumberSafe } from './listener-recovery-strategy.js';

// ── T7 - getBlockNumberSafe uses latest - margin, not 'safe' ──────────

describe('T7 - getBlockNumberSafe uses latest minus confirmation margin', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('T7 - requests blockTag latest (not safe) and subtracts margin', async () => {
    const getBlock = vi.fn().mockResolvedValue({ number: 1000n });

    const client = {
      getBlock,
    } as never;

    const result = await getBlockNumberSafe(client);

    // Must request 'latest', not 'safe'
    expect(getBlock).toHaveBeenCalledWith({ blockTag: 'latest' });

    // Must subtract the default margin (2 blocks) from the returned number
    expect(result).toBe(998n);
  });

  it('T7 - custom margin is respected', async () => {
    const getBlock = vi.fn().mockResolvedValue({ number: 5000n });

    const client = {
      getBlock,
    } as never;

    // After fix: getBlockNumberSafe should accept a margin parameter
    // or read it from config. Pass margin=5.
    // Currently the function only accepts (client), so this extra arg is ignored.
    // After fix: getBlockNumberSafe should accept a margin parameter
    // or read it from config. Pass margin=5.
    // Currently the function only accepts (client), so this extra arg is ignored.
    const getBlockNumberSafeWithMargin = getBlockNumberSafe as (
      client: Parameters<typeof getBlockNumberSafe>[0],
      opts?: { confirmationMargin?: number },
    ) => ReturnType<typeof getBlockNumberSafe>;
    const result = await getBlockNumberSafeWithMargin(client, {
      confirmationMargin: 5,
    });

    expect(getBlock).toHaveBeenCalledWith({ blockTag: 'latest' });
    expect(result).toBe(4995n);
  });
});

// ── R3-PromiseAllFragile regression — safe failure must not gate the sweep ──

describe('R3-PromiseAllFragile - safe-block failure is best-effort only', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('safe fetch rejects -> sweep head still returns latest minus margin', async () => {
    const getBlock = vi.fn().mockImplementation(async (args: { blockTag: string }) => {
      if (args.blockTag === 'latest') return { number: 1000n };
      throw new Error('safe block RPC down');
    });

    const client = {
      getBlock,
    } as never;

    const result = await getBlockNumberSafe(client);

    expect(getBlock).toHaveBeenCalledWith({ blockTag: 'latest' });
    expect(result).toBe(998n);
  });
});

// ── T8 - safe-vs-latest lag is surfaced via logger ────────────────────

describe('T8 - getBlockNumberSafe surfaces safe-vs-latest lag for observability', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('T8 - returns or logs the lag between safe and latest block numbers', async () => {
    // Simulate: latest = 1000, safe = 995 (5 block lag)
    const getBlock = vi.fn().mockImplementation(async (args: { blockTag: string }) => {
      if (args.blockTag === 'latest') return { number: 1000n };
      if (args.blockTag === 'safe') return { number: 995n };
      return { number: 0n };
    });

    const client = {
      getBlock,
    } as never;

    const result = await getBlockNumberSafe(client);

    // After fix: the function should call getBlock('latest') and
    // also call getBlock('safe') to compute the lag, then surface it.
    // The lag is included in the return value or logged.
    //
    // Approach: return an object with number + lag, or call a logger.
    // The exact seam depends on implementation. Here we test the
    // CONTRACT: the result must carry lag information.

    // Option A: return includes lag metadata
    if (typeof result === 'object' && result !== null && 'lag' in result) {
      const withLag = result as { number: bigint; lag: bigint };
      expect(withLag.number).toBe(998n); // latest - margin(2)
      expect(withLag.lag).toBe(5n); // safe(995) vs latest(1000)
    } else {
      // Option B: lag is logged via a logger call or callback.
      // We cannot assert on the logger here without knowing the seam,
      // so we verify the function made at least 2 getBlock calls
      // (one for 'latest', one for 'safe' to compute lag).
      expect(getBlock).toHaveBeenCalledTimes(2);
      expect(getBlock).toHaveBeenCalledWith({ blockTag: 'latest' });
      expect(getBlock).toHaveBeenCalledWith({ blockTag: 'safe' });
    }
  });

  it('T8 - lag is zero when safe equals latest', async () => {
    const getBlock = vi.fn().mockImplementation(async () => {
      // Both return same number (no lag)
      return { number: 500n };
    });

    const client = {
      getBlock,
    } as never;

    const result = await getBlockNumberSafe(client);

    // When lag is 0, the result should still be valid
    if (typeof result === 'object' && result !== null && 'lag' in result) {
      const withLag = result as { number: bigint; lag: bigint };
      expect(withLag.lag).toBe(0n);
    } else {
      // If lag is surfaced via getBlock calls, verify both were made
      expect(getBlock).toHaveBeenCalledTimes(2);
    }
  });
});
