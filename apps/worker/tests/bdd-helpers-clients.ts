import type { PublicClient, WalletClient } from 'viem';
import { labelToAddress } from './label-address.js';

/**
 * Minimal mock PublicClient used by BDD tests that need viem RPC calls.
 */
export function mockPublicClient(): PublicClient {
  return {
    getTransactionCount: async () => 0,
    getBlock: async () => ({ baseFeePerGas: 20_000_000_000n }),
    readContract: async () => 100_000n,
    simulateContract: async () => ({
      request: { to: '0x0000000000000000000000000000000000000000' as `0x${string}`, data: '0x' },
    }),
    waitForTransactionReceipt: async () => ({ status: 'success' as const, blockNumber: 100n }),
  } as unknown as PublicClient;
}

/**
 * Minimal mock WalletClient used by BDD tests that need to sign transactions.
 */
export function mockWalletClient(): WalletClient {
  return {
    account: { address: `0x${'aa'.repeat(20)}` } as WalletClient['account'],
    writeContract: async () => `0x${'ff'.repeat(32)}` as `0x${string}`,
  } as unknown as WalletClient;
}

// ── Tier name mapping ────────────────────────────────────────────────

export const TIER_NAMES = {
  TIER_1: 1,
  TIER_2: 2,
  TIER_3: 3,
  TIER_4: 4,
  TIER_5: 5,
  TIER_6: 6,
} as const;

/** Resolve a BDD tier name string to its numeric id. */
export function resolveTierId(tierName: string): number {
  const key = tierName.trim() as keyof typeof TIER_NAMES;
  const id = TIER_NAMES[key];
  if (id === undefined) {
    throw new Error(
      `Unknown tier: "${tierName}" — must be one of ${Object.keys(TIER_NAMES).join(', ')}`,
    );
  }
  return id;
}

// ── BDD Player ─────────────────────────────────────────────────────

/** Length of an Ethereum hex address including 0x prefix. */
export const ETH_ADDRESS_LENGTH = 42;

import type { GameType } from '@cryptoduels/shared/types/duel';

export interface BDDPlayer {
  address: `0x${string}`;
  tierId: number;
  gameType: GameType;
}

/**
 * Create a BDD player from a wallet label string.
 *
 * The label is a human name (`0xjoin`, `P4`), not an address. It has to be
 * converted, not zero-padded: `'0xjoin'.padEnd(42, '0')` is the right length
 * and still invalid, because `j`, `o`, `i`, `n` are not hex digits, and
 * `normalizeAddress` rejects it. See `labelToAddress`.
 */
export function createBDDPlayer(
  wallet: string,
  tierName = 'TIER_1',
  gameType: GameType = 0,
): BDDPlayer {
  const address = labelToAddress(wallet);
  const tierId = resolveTierId(tierName);
  return { address, tierId, gameType };
}

/** Build a factory that emits sequential player addresses. */
export function makePlayerFactory(): (tierId?: number, gameType?: GameType) => BDDPlayer {
  let counter = 0;

  return (tierId = 1, gameType = 0 as GameType): BDDPlayer => {
    counter += 1;
    const padded = counter.toString().padStart(40, '0');
    const address: `0x${string}` = `0x${padded}` as `0x${string}`;
    return { address, tierId, gameType };
  };
}

// ── WS Handler mock helpers ─────────────────────────────────────────

import type { SiweVerifier } from '../src/auth/siwe.js';

/** Create a SIWE verifier stub — satisfy SiweVerifier for handler deps. */
export function mockSiweVerifier(): SiweVerifier {
  return {
    async verify(_messageStr: string, _signature: string, _expectedNonce: string) {
      return { success: true, address: `0x${'00'.repeat(20)}` as `0x${string}` };
    },
  } as SiweVerifier;
}
