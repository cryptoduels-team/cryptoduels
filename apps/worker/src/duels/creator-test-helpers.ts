/**
 * Shared helpers and fixtures for DuelCreator test files.
 * NOT a test file — no .test. suffix.
 *
 * This module is imported from test files that run in vitest context,
 * so vi is available via the global vitest environment.
 */

import type { PublicClient, WalletClient } from 'viem';
import { vi } from 'vitest';
import type { Config } from '../config.js';

export const PLAYER1 = '0x1111111111111111111111111111111111111111' as const;
export const PLAYER2 = '0x2222222222222222222222222222222222222222' as const;
export const TX_HASH =
  '0xabcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890' as const;
export const VAULT_ADDRESS = '0x3333333333333333333333333333333333333333' as const;
export const VRF_ADDRESS = '0x4444444444444444444444444444444444444444' as const;
export const TESTNET_VRF_ADDRESS = '0x5555555555555555555555555555555555555555' as const;

export const COIN_FLIP = 0 as const; // VRF game
export const CHESS = 3 as const; // Skill game
export const VRF_CALLBACK_GAS_LIMIT = 500_000n; // mirrors creator.ts; used in V4 formula assertions

export const DUEL_ID = 42n;
export const REPLAY_HASH = `0x${'cc'.repeat(32)}` as `0x${string}`;
export const OPERATOR_ACCOUNT = { address: `0x${'aa'.repeat(20)}` } as const;

export function makeCfg(overrides?: Partial<Config>): Config {
  return {
    vaultAddress: VAULT_ADDRESS,
    vrfAddress: VRF_ADDRESS,
    testnetVrfAddress: '',
    autoTestnetVrfFulfill: false,
    chainId: 2020,
    roninRpcUrl: 'https://rpc.example.com',
    ...overrides,
  } as Config;
}

export function makePublicClient(overrides?: Record<string, unknown>): PublicClient {
  return {
    getBlock: vi.fn().mockResolvedValue({ baseFeePerGas: 20_000_000_000n }),
    readContract: vi.fn().mockResolvedValue(100_000_000_000_000n),
    simulateContract: vi.fn().mockResolvedValue({ request: { to: VAULT_ADDRESS, data: '0x' } }),
    waitForTransactionReceipt: vi.fn().mockResolvedValue({ status: 'success', blockNumber: 100n }),
    ...overrides,
  } as unknown as PublicClient;
}

export function makeWalletClient(): WalletClient {
  return {
    account: OPERATOR_ACCOUNT,
    writeContract: vi.fn().mockResolvedValue(TX_HASH),
  } as unknown as WalletClient;
}

export function makeNonceQueue() {
  return {
    enqueue: vi.fn(async (_key: string, fn: (nonce: number) => Promise<unknown>) => fn(42)),
  };
}

export type MockNonceQueue = ReturnType<typeof makeNonceQueue>;

export interface Deps {
  publicClient: PublicClient;
  walletClient: WalletClient;
  nonceQueue: MockNonceQueue;
  cfg: Config;
}
