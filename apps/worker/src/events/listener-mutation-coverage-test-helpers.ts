/**
 * Shared test helpers for listener-mutation-coverage tests.
 * NOT a test file — no .test. suffix so vitest does not collect it.
 *
 * NOTE: vi.mock('../logger.js') is file-scoped and cannot be shared here.
 * Each test file that needs it must declare it at the top.
 */

import type { Log, PublicClient } from 'viem';
import { vi } from 'vitest';
import type { Config } from '../config.js';

export const VAULT = '0x3333333333333333333333333333333333333333' as `0x${string}`;

export function makeConfig(overrides?: Partial<Config>): Config {
  return {
    vaultAddress: VAULT,
    vaultDeployBlock: 50,
    eventsPollIntervalMs: 1000,
    ...overrides,
  } as Config;
}

// Structural fixture: shape matches viem Log, values are placeholders for logic-only tests.
export function makeLog(blockNumber: bigint): Log {
  return {
    address: VAULT,
    blockHash: '0x0000000000000000000000000000000000000000000000000000000000000001',
    blockNumber,
    data: '0x',
    logIndex: 0,
    topics: ['0x01' as `0x${string}`] as [`0x${string}`],
    transactionHash: '0xaa' as `0x${string}`,
    transactionIndex: 0,
    removed: false,
  } as Log;
}

export function makeHttpClient(opts: { blockNumber?: bigint; events?: Log[] | Log[][] }) {
  let callIdx = 0;
  const events = opts.events ?? [];
  return {
    getBlockNumber: vi.fn().mockResolvedValue(opts.blockNumber ?? 100n),
    getBlock: vi.fn().mockResolvedValue({ number: opts.blockNumber ?? 100n }),
    getContractEvents: vi.fn().mockImplementation(() => {
      // If events is array of arrays, return per-call. Else return same array.
      if (Array.isArray(events) && Array.isArray(events[0])) {
        const arr = (events as Log[][])[callIdx++] ?? [];
        return Promise.resolve(arr);
      }
      return Promise.resolve(events);
    }),
  } as unknown as PublicClient;
}
