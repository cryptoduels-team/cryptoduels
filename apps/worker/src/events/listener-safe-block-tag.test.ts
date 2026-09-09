/**
 * Event listener — safe block tag.
 *
 * Verify that getBlock is called with { blockTag: 'latest' } (with confirmation margin).
 * Ronin OP Stack `safe` lags chain head by 5-6 min; we use latest - margin instead.
 * The safe block is still fetched to compute the lag for observability.
 */

import type { Log, PublicClient } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const calls: Array<Record<string, unknown>> = [];

const loggerMock = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
};

vi.mock('../logger.js', () => ({ logger: loggerMock }));

function createMockClient(blockNumber: bigint): PublicClient {
  return {
    getBlock: vi.fn().mockResolvedValue({ number: blockNumber }),
    getBlockNumber: vi.fn().mockResolvedValue(blockNumber),
    getContractEvents: vi.fn().mockImplementation(async (params: Record<string, unknown>) => {
      calls.push(params);
      return [] as unknown as Log[];
    }),
    watchContractEvent: vi.fn(),
  } as unknown as PublicClient;
}

beforeEach(() => {
  calls.length = 0;
  loggerMock.info.mockReset();
  loggerMock.warn.mockReset();
  loggerMock.error.mockReset();
  loggerMock.debug.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
});

describe('Item 11 — Safe block tag in listener (SBT)', () => {
  it('SBT.1 — replay path calls getBlock with blockTag: latest (not safe)', async () => {
    const { EventListener } = await import('../events/listener.js');

    const client = createMockClient(100n);
    const cfg = {
      vaultAddress: '0x1234567890123456789012345678901234567890' as `0x${string}`,
      vaultDeployBlock: '1',
      eventsPollIntervalMs: 999_999,
    };

    const listener = new EventListener(client, null, cfg as never, async () => {});

    vi.useFakeTimers();
    await listener.start(1n);
    listener.stop();
    vi.useRealTimers();

    const getBlockFn = client.getBlock as ReturnType<typeof vi.fn>;
    expect(getBlockFn.mock.calls.length).toBeGreaterThan(0);
    // Now uses 'latest' (with margin) instead of 'safe'
    const blockTags = getBlockFn.mock.calls.map(
      (call: Record<string, unknown>[]) => call[0] as { blockTag: string },
    );
    expect(blockTags.some((c) => c.blockTag === 'latest')).toBe(true);
  });

  it('SBT.2 — polling path calls getBlock with blockTag: latest (not safe)', async () => {
    const { EventListener } = await import('../events/listener.js');

    const client = createMockClient(100n);
    const cfg = {
      vaultAddress: '0x1234567890123456789012345678901234567890' as `0x${string}`,
      vaultDeployBlock: '1',
      eventsPollIntervalMs: 10,
    };

    const listener = new EventListener(client, null, cfg as never, async () => {});

    vi.useFakeTimers();
    await listener.start(1n);
    listener.stop();

    const getBlockFn = client.getBlock as ReturnType<typeof vi.fn>;
    expect(getBlockFn.mock.calls.length).toBeGreaterThan(0);
    const blockTags = getBlockFn.mock.calls.map(
      (call: Record<string, unknown>[]) => call[0] as { blockTag: string },
    );
    expect(blockTags.some((c) => c.blockTag === 'latest')).toBe(true);

    vi.useRealTimers();
  });
});
