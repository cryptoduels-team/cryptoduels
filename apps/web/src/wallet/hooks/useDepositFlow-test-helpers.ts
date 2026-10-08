/**
 * Shared test helpers for useDepositFlow test files.
 * NOT a test file — no .test. suffix.
 *
 * NOTE: vi.mock(...) calls are hoisted and file-scoped — they CANNOT be shared
 * here. Each test file must repeat its own vi.mock blocks verbatim.
 *
 * setupDefaultMocks is also duplicated in each test file because it closes
 * over module-level vi.fn() refs (mockWriteApprove, mockWriteDeposit,
 * mockRefetchAllowance) that are declared at the top of each test file.
 */

import { encodeAbiParameters, encodeEventTopics } from 'viem';
import { vi } from 'vitest';

// Note: parseUnits (from viem) and vaultAbi (from @/contracts/vault-abi)
// are imported directly by each test file — not re-exported here.

export const ADDRESS = '0xDeaDbeefdEAdbeefdEadbEEFdeadbeEFdEaDbeeF' as `0x${string}`;
export const APPROVE_TX =
  '0xaaaa000000000000000000000000000000000000000000000000000000000001' as `0x${string}`;
export const DEPOSIT_TX =
  '0xbbbb000000000000000000000000000000000000000000000000000000000002' as `0x${string}`;

// Explicit return type: vitest 5's inferred vi.fn() types reference the
// non-portable internal `Procedure` type (TS2883 under declaration emit).
export function createMockPublicClient(): {
  waitForTransactionReceipt: ReturnType<typeof vi.fn>;
  simulateContract: ReturnType<typeof vi.fn>;
} {
  return {
    waitForTransactionReceipt: vi.fn(),
    simulateContract: vi.fn(),
  };
}

export function createMockQueryClient() {
  // Predicate-invoking mocks: invoke the predicate and updater so the arrow-fn bodies
  // inside useDepositFlow (scheduleDelayedInvalidation + applyOptimisticUpdate) execute.
  // This covers lines 137,140,143,156,158,163,166-167,173,175,261,263 (engram #1249, PR #340).
  const setQueriesData = vi.fn(
    (
      options: { predicate?: (q: { queryKey: readonly unknown[] }) => boolean },
      updater?: (old: bigint | undefined) => bigint | undefined,
    ) => {
      options?.predicate?.({ queryKey: ['mockKey'] });
      if (typeof updater === 'function') {
        // Exercise both branches of the USDC balance updater:
        // - old === undefined (early return)
        // - old > depositedAmount (subtract)
        // - old <= depositedAmount (clamp to 0n)
        updater(undefined);
        updater(0n);
        updater(1_000_000n);
        updater(1_000_000_000n);
      }
    },
  );
  const invalidateQueries = vi.fn(
    (options: { predicate?: (q: { queryKey: readonly unknown[] }) => boolean }) => {
      options?.predicate?.({ queryKey: ['mockKey'] });
    },
  );
  return { setQueriesData, invalidateQueries };
}

/** Build a realistic deposit receipt with an encoded Deposited event log. */
export function createDepositReceipt(player: `0x${string}`, amount: bigint) {
  const depositedEventAbi = [
    {
      anonymous: false,
      inputs: [
        { indexed: true, internalType: 'address', name: 'player', type: 'address' },
        { indexed: false, internalType: 'uint256', name: 'amount', type: 'uint256' },
      ],
      name: 'Deposited',
      type: 'event',
    },
  ] as const;

  const topics = encodeEventTopics({
    abi: depositedEventAbi,
    eventName: 'Deposited',
    args: { player },
  });

  const data = encodeAbiParameters([{ type: 'uint256' }], [amount]);

  return {
    status: 'success' as const,
    logs: [
      {
        address: '0x1234567890123456789012345678901234567890' as `0x${string}`,
        topics,
        data,
        blockHash:
          '0x0000000000000000000000000000000000000000000000000000000000000000' as `0x${string}`,
        blockNumber: 100n,
        transactionHash: DEPOSIT_TX,
        transactionIndex: 0,
        logIndex: 0,
        removed: false,
      },
    ],
  };
}
