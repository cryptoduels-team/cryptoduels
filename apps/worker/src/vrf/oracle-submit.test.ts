/**
 * VRF fulfill submit estimation — fail-soft fallbacks (review fix H3).
 *
 * Covers:
 *  (a) estimateGas rejection falls back to the 3_500_000n gas floor
 *  (b) estimateFeesPerGas rejection falls back to the Ronin 20 gwei floor
 *  (c) the happy path passes the estimated values through
 *
 * @module vrf/oracle-submit.test
 */

import { parseGwei } from 'viem';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../logger.js';
import { estimateFulfillSubmitCost } from './oracle-submit.js';
import { COORDINATOR, makeMockPublicClient, ORACLE_KEY, REQ_HASH } from './oracle-test-mocks.js';
import { prove } from './prover.js';

const proof = prove(BigInt('0x1234'), ORACLE_KEY);

describe('estimateFulfillSubmitCost', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('(a) estimateGas rejection falls back to the 3_500_000n gas floor', async () => {
    const publicClient = makeMockPublicClient({
      estimateGas: vi.fn().mockRejectedValue(new Error('RPC down')),
    });
    const warnSpy = vi.spyOn(logger, 'warn');

    const est = await estimateFulfillSubmitCost({
      publicClient,
      coordinatorAddress: COORDINATOR,
      proof,
      reqHash: REQ_HASH,
    });

    // Forge-measured ~2.7M gas for a real fulfill; 500k would revert on-chain.
    expect(est.gasLimit).toBe(3_500_000n);
    expect(warnSpy).toHaveBeenCalledWith(
      'vrf_estimateGas_failed',
      expect.objectContaining({ action: 'vrf_estimateGas_failed' }),
    );
  });

  it('(b) estimateFeesPerGas rejection falls back to the Ronin 20 gwei floor', async () => {
    const publicClient = makeMockPublicClient({
      estimateFeesPerGas: vi.fn().mockRejectedValue(new Error('RPC down')),
    });
    const warnSpy = vi.spyOn(logger, 'warn');

    const est = await estimateFulfillSubmitCost({
      publicClient,
      coordinatorAddress: COORDINATOR,
      proof,
      reqHash: REQ_HASH,
    });

    const twentyGwei = parseGwei('20');
    expect(est.maxPriorityFeePerGas).toBe(twentyGwei);
    expect(est.maxFeePerGas).toBe(twentyGwei);
    expect(warnSpy).toHaveBeenCalledWith(
      'vrf_estimateFeesPerGas_failed',
      expect.objectContaining({ action: 'vrf_estimateFeesPerGas_failed' }),
    );
  });

  it('(c) passes the estimated values through on the happy path', async () => {
    // Mock defaults: estimateGas 300_000n, fees 22 gwei / 20 gwei.
    const publicClient = makeMockPublicClient();

    const est = await estimateFulfillSubmitCost({
      publicClient,
      coordinatorAddress: COORDINATOR,
      proof,
      reqHash: REQ_HASH,
    });

    // 300_000n * 1.2 estimate buffer.
    expect(est.gasLimit).toBe(360_000n);
    expect(est.maxFeePerGas).toBe(22_000_000_000n);
    expect(est.maxPriorityFeePerGas).toBe(20_000_000_000n);
  });
});
