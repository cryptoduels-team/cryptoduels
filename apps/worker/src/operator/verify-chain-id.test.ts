/**
 * Unit tests for the operator chain-verification guard: a misconfigured
 * RONIN_RPC_URL (wrong network) must fail fast at bootstrap, before the
 * operator signs anything against the wrong chain.
 */
import { describe, expect, it } from 'vitest';
import { ChainIdMismatchError, verifyChainId } from './clients.js';

describe('verifyChainId', () => {
  it('passes when the RPC serves the expected chain', async () => {
    await expect(verifyChainId({ getChainId: async () => 2020 }, 2020)).resolves.toBeUndefined();
  });

  it('throws ChainIdMismatchError with both ids on mismatch', async () => {
    const promise = verifyChainId({ getChainId: async () => 1 }, 2020);
    await expect(promise).rejects.toBeInstanceOf(ChainIdMismatchError);
    await promise.catch((err: ChainIdMismatchError) => {
      expect(err.expected).toBe(2020);
      expect(err.actual).toBe(1);
      expect(err.message).toContain('RONIN_RPC_URL points to the wrong network');
    });
  });

  it('propagates transport errors as-is (connection failure is a different failure mode)', async () => {
    await expect(
      verifyChainId(
        {
          getChainId: async () => {
            throw new Error('connection refused');
          },
        },
        2020,
      ),
    ).rejects.toThrow('connection refused');
  });
});
