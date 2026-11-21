/**
 * VRF oracle service — nonce-queue routing tests (h) and (i), split from
 * oracle-service.test.ts (line-count split; helpers duplicated from it).
 *
 * Covers:
 *  (h) fulfill submit routes through the injected nonce queue (S3 gate)
 *  (i) a rejected queue submit is dropped with vrf_fulfill_failed, no retry
 *
 * @module vrf/oracle-service.queue.test
 */

import type { Address, PublicClient, WalletClient } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../logger.js';
import { createVrfOracleService, type VrfOracleDeps } from './oracle-service.js';

// ── Constants ──────────────────────────────────────────────────────────

const COORDINATOR: Address = '0x1111111111111111111111111111111111111111';
const ORACLE_KEY: `0x${string}` = `0x${'aa'.repeat(32)}` as `0x${string}`;
const REQ_HASH: `0x${string}` =
  '0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890' as `0x${string}`;

// ── Helpers (duplicated from oracle-service.test.ts) ───────────────────

function makeMockPublicClient(overrides: Partial<PublicClient> = {}): PublicClient {
  return {
    getBlockNumber: vi.fn().mockResolvedValue(100n),
    readContract: vi.fn().mockResolvedValue([
      '0x0000000000000000000000000000000000000000',
      '0x0000000000000000000000000000000000000000',
      0n,
      500_000n,
      21n,
      20_000_000_000_000n,
      false, // fulfilled = false by default
      0n,
    ]),
    estimateGas: vi.fn().mockResolvedValue(300_000n),
    estimateFeesPerGas: vi.fn().mockResolvedValue({
      maxFeePerGas: 22_000_000_000n,
      maxPriorityFeePerGas: 20_000_000_000n,
    }),
    waitForTransactionReceipt: vi.fn().mockResolvedValue({
      status: 'success' as const,
      transactionHash: '0x9999999999999999999999999999999999999999999999999999999999999999',
    }),
    getContractEvents: vi.fn().mockResolvedValue([]),
    getBlock: vi.fn().mockResolvedValue({
      number: 100n,
      timestamp: Math.floor(Date.now() / 1000),
    }),
    ...overrides,
  } as unknown as PublicClient;
}

function makeMockWalletClient(overrides: Partial<WalletClient> = {}): WalletClient {
  return {
    account: {
      address: '0xoperator12345678901234567890123456789012' as Address,
    },
    writeContract: vi
      .fn()
      .mockResolvedValue('0x8888888888888888888888888888888888888888888888888888888888888888'),
    ...overrides,
  } as unknown as WalletClient;
}

function makeDeps(overrides: Partial<VrfOracleDeps> = {}): VrfOracleDeps {
  return {
    publicClient: makeMockPublicClient(),
    walletClient: makeMockWalletClient(),
    wsPublicClient: null,
    coordinatorAddress: COORDINATOR,
    oracleKey: ORACLE_KEY,
    ...overrides,
  } as VrfOracleDeps;
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('fulfill (nonce-queue routing)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    // A spy left behind by a failing assertion would silence or duplicate log
    // assertions in the tests that follow it.
    vi.restoreAllMocks();
  });

  it('(h) routes the submit through the injected nonce queue and passes its nonce to writeContract', async () => {
    const writeContract = vi.fn().mockResolvedValue('0x1234');
    const walletClient = makeMockWalletClient({ writeContract });
    const enqueue = vi.fn(async (_id: string, send: (nonce: number) => Promise<string>) =>
      send(42),
    );
    const deps = makeDeps({
      walletClient,
      nonceQueue: { enqueue } as unknown as VrfOracleDeps['nonceQueue'],
    });
    const service = createVrfOracleService(deps);
    await service.start();

    const now = Date.now();
    vi.setSystemTime(now);

    await service.__testFulfill(REQ_HASH, now);

    // The queue owns the nonce, and the key must not start with 'createDuel:'
    // so the hourly volume cap never gates a fulfill.
    expect(enqueue).toHaveBeenCalledTimes(1);
    const key = enqueue.mock.calls[0]?.[0];
    expect(key).toBe(`vrfFulfill:${REQ_HASH}`);
    expect(String(key).startsWith('createDuel:')).toBe(false);
    expect(writeContract).toHaveBeenCalledTimes(1);
    expect(writeContract).toHaveBeenCalledWith(
      expect.objectContaining({
        functionName: 'fulfillRandomSeed',
        nonce: 42,
      }),
    );

    service.stop();
  });

  it('(i) a rejected nonce-queue submit is dropped and logged, without a retry', async () => {
    const writeContract = vi.fn();
    const walletClient = makeMockWalletClient({ writeContract });
    const enqueue = vi.fn().mockRejectedValue(new Error('NonceQueue is draining'));
    const deps = makeDeps({
      walletClient,
      nonceQueue: { enqueue } as unknown as VrfOracleDeps['nonceQueue'],
    });
    const service = createVrfOracleService(deps);
    const errorSpy = vi.spyOn(logger, 'error');

    const now = Date.now();
    vi.setSystemTime(now);

    // Same failure semantics as a failed direct submit (ADR-0033 settle ladder
    // bounds it): logged, no in-flight retry, request stays retryable.
    await service.__testFulfill(REQ_HASH, now);
    expect(writeContract).not.toHaveBeenCalled();
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith(
      'vrf_fulfill_failed',
      expect.objectContaining({ action: 'vrf_fulfill_failed' }),
    );

    // The request is not marked seen: the next poll re-enqueues the submit.
    await service.__testFulfill(REQ_HASH, now);
    expect(enqueue).toHaveBeenCalledTimes(2);

    service.stop();
  });
});
