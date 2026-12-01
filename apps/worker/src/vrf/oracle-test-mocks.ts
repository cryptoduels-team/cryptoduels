/**
 * Shared viem client mocks for the VRF oracle tests — extracted from
 * oracle-service.test.ts and oracle-service.queue.test.ts (review fix M6).
 *
 * The default `readContract` return is the honest shape the service reads:
 * production casts `(status as { fulfilled: boolean }).fulfilled`, so the old
 * positional 8-tuple (whose `fulfilled` was `undefined`) only worked by
 * accident — falsy where an honest `false` should have been.
 *
 * @module vrf/oracle-test-mocks
 */

import type { Address, PublicClient, WalletClient } from 'viem';
import { vi } from 'vitest';
import type { NonceQueue } from '../operator/nonce-queue.js';
import type { VrfOracleDeps } from './oracle-service.js';

// A queue whose enqueue runs the callback with the next nonce: the default for
// makeDeps, so the non-queue oracle tests exercise the enqueue path end to end
// without asserting on the queue.
function makeDefaultNonceQueue(): NonceQueue {
  return {
    enqueue: vi.fn(async (_key: string, send: (nonce: number) => Promise<`0x${string}`>) =>
      send(0),
    ),
  } as unknown as NonceQueue;
}

// ── Constants ──────────────────────────────────────────────────────────

export const COORDINATOR: Address = '0x1111111111111111111111111111111111111111';
export const ORACLE_KEY: `0x${string}` = `0x${'aa'.repeat(32)}` as `0x${string}`;
export const REQ_HASH: `0x${string}` =
  '0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890' as `0x${string}`;

// ── Helpers ────────────────────────────────────────────────────────────

export function makeMockPublicClient(overrides: Partial<PublicClient> = {}): PublicClient {
  return {
    getBlockNumber: vi.fn().mockResolvedValue(100n),
    // Honest shape: the service reads `status.fulfilled`, not a tuple slot.
    readContract: vi.fn().mockResolvedValue({ fulfilled: false }),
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

export function makeMockWalletClient(overrides: Partial<WalletClient> = {}): WalletClient {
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

export function makeDeps(overrides: Partial<VrfOracleDeps> = {}): VrfOracleDeps {
  return {
    publicClient: makeMockPublicClient(),
    walletClient: makeMockWalletClient(),
    wsPublicClient: null,
    coordinatorAddress: COORDINATOR,
    oracleKey: ORACLE_KEY,
    nonceQueue: makeDefaultNonceQueue(),
    ...overrides,
  } as VrfOracleDeps;
}
