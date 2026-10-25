import type { PublicClient } from 'viem';
import { describe, expect, it, type Mock, vi } from 'vitest';
import { fetchContractEventsChunks } from './rpc-log-range';

/**
 * Build a mock client where:
 * - each call to `getContractEvents` is recorded in `calls`
 * - the return value comes from `returnValues` (popped in order, or `[]` if empty)
 */
function makeClient(): {
  client: PublicClient & { getContractEvents: Mock; getBlockNumber: Mock };
  calls: { fromBlock: bigint; toBlock: bigint }[];
  returnValues: unknown[][];
} {
  const calls: { fromBlock: bigint; toBlock: bigint }[] = [];
  const returnValues: unknown[][] = [];

  const getContractEvents = vi.fn(
    async (opts: { fromBlock?: bigint; toBlock?: bigint | string }) => {
      const fromBlock = opts.fromBlock ?? 0n;
      const toBlockStr = opts.toBlock;
      let toBlock: bigint;
      if (typeof toBlockStr === 'string') {
        toBlock = BigInt(await getBlockNumber());
      } else {
        toBlock = BigInt(toBlockStr ?? 0n);
      }
      calls.push({ fromBlock, toBlock });
      // Pop next return value, default to []
      const next = returnValues.shift();
      return next ?? [];
    },
  );

  const getBlockNumber = vi.fn<() => Promise<bigint>>().mockResolvedValue(100_000n);

  const client = {
    getContractEvents,
    getBlockNumber,
  } as unknown as PublicClient & { getContractEvents: Mock; getBlockNumber: Mock };

  return { client, calls, returnValues };
}

describe('fetchContractEventsChunks', () => {
  describe('RPC limit enforcement (S1)', () => {
    it('splits a 2000-block lookback into exactly 10 chunks of 200 blocks each', async () => {
      const { client, calls, returnValues } = makeClient();
      client.getBlockNumber.mockResolvedValue(2000n);
      returnValues.push([{ ok: true }]); // one value for all 10 calls

      // from=1, to=2000 → exactly 2000 blocks (inclusive) → 10 chunks
      await fetchContractEventsChunks(client, { address: '0x1111', abi: [] }, 1n, 2000n);

      expect(calls.length).toBe(10);

      // Every call spans at most 199 (200 inclusive)
      for (const c of calls) {
        const span = c.toBlock - c.fromBlock;
        expect(span).toBeLessThanOrEqual(199n);
        expect(span).toBeGreaterThanOrEqual(0n);
      }

      // Verify sequential coverage
      expect(calls[0]!.fromBlock).toBe(1n);
      expect(calls[0]!.toBlock).toBe(200n);
      expect(calls[9]!.fromBlock).toBe(1801n);
      expect(calls[9]!.toBlock).toBe(2000n);
    });

    it('uses live head when toBlock is "latest"', async () => {
      const { client, calls, returnValues } = makeClient();
      client.getBlockNumber.mockResolvedValue(500n);
      returnValues.push([{ ok: true }]);

      await fetchContractEventsChunks(client, { address: '0x1111', abi: [] }, 300n, 'latest');

      // 500 - 300 + 1 = 201 blocks → 2 chunks
      expect(calls.length).toBe(2);
      expect(calls[0]!.fromBlock).toBe(300n);
      expect(calls[0]!.toBlock).toBe(499n);
      expect(calls[1]!.fromBlock).toBe(500n);
      expect(calls[1]!.toBlock).toBe(500n);
    });
  });

  describe('edge boundaries (S3)', () => {
    it('exact 200-block range → 1 call', async () => {
      const { client, calls, returnValues } = makeClient();
      client.getBlockNumber.mockResolvedValue(199n);
      returnValues.push([]);
      // 0..199 = 200 inclusive, span 199
      await fetchContractEventsChunks(client, { address: '0x1111', abi: [] }, 0n, 199n);
      expect(calls.length).toBe(1);
      expect(calls[0]!.toBlock - calls[0]!.fromBlock).toBe(199n);
    });

    it('201-block range → 2 calls', async () => {
      const { client, calls, returnValues } = makeClient();
      client.getBlockNumber.mockResolvedValue(200n);
      returnValues.push([]);
      // 0..200 = 201 inclusive, span 200 → 2 chunks
      await fetchContractEventsChunks(client, { address: '0x1111', abi: [] }, 0n, 200n);
      expect(calls.length).toBe(2);
      expect(calls[0]!.fromBlock).toBe(0n);
      expect(calls[0]!.toBlock).toBe(199n);
      expect(calls[1]!.fromBlock).toBe(200n);
      expect(calls[1]!.toBlock).toBe(200n);
    });

    it('empty range (from > to) → no calls, returns []', async () => {
      const { client, calls, returnValues } = makeClient();
      returnValues.push([]);
      const result = await fetchContractEventsChunks(
        client,
        { address: '0x1111', abi: [] },
        500n,
        300n,
      );
      expect(calls.length).toBe(0);
      expect(result).toEqual([]);
    });

    it('single-block range (from === to) → 1 call for 1 block', async () => {
      const { client, calls, returnValues } = makeClient();
      client.getBlockNumber.mockResolvedValue(100n);
      returnValues.push([]);
      const result = await fetchContractEventsChunks(
        client,
        { address: '0x1111', abi: [] },
        100n,
        100n,
      );
      expect(calls.length).toBe(1);
      expect(calls[0]!.fromBlock).toBe(100n);
      expect(calls[0]!.toBlock).toBe(100n);
      expect(result).toEqual([]);
    });
  });

  describe('aggregation (S2)', () => {
    it('returns logs from all chunks concatenated in order', async () => {
      const { client, calls, returnValues } = makeClient();
      client.getBlockNumber.mockResolvedValue(500n);
      // 501 blocks → 3 chunks (200, 200, 101). One log per chunk.
      returnValues.push([{ chunk: 1, blockNumber: 10n }]);
      returnValues.push([{ chunk: 2, blockNumber: 300n }]);
      returnValues.push([{ chunk: 3, blockNumber: 500n }]);

      const result = await fetchContractEventsChunks(
        client,
        { address: '0x1111', abi: [], eventName: 'Foo' },
        0n,
        'latest',
      );

      expect(calls.length).toBe(3);
      expect(result).toEqual([
        { chunk: 1, blockNumber: 10n },
        { chunk: 2, blockNumber: 300n },
        { chunk: 3, blockNumber: 500n },
      ]);
    });
  });

  describe('empty chunks (S4)', () => {
    it('chunk returning 0 logs is not an error', async () => {
      const { client, returnValues } = makeClient();
      client.getBlockNumber.mockResolvedValue(100n);
      // Leave returnValues empty → defaults to []
      const result = await fetchContractEventsChunks(
        client,
        { address: '0x1111', abi: [] },
        0n,
        100n,
      );
      expect(result).toEqual([]);
    });
  });

  describe('fail-closed error propagation (S4)', () => {
    it('network error in a chunk propagates without returning partial results', async () => {
      const { client } = makeClient();
      client.getBlockNumber.mockResolvedValue(500n);
      // 501 blocks → 3 chunks. Return data on first, error on second.
      (client.getContractEvents as Mock)
        .mockResolvedValueOnce([{ blockNumber: 10n }])
        .mockRejectedValueOnce(new Error('network unreachable'));

      await expect(
        fetchContractEventsChunks(
          client,
          { address: '0x1111', abi: [], eventName: 'Foo' },
          0n,
          'latest',
        ),
      ).rejects.toThrow('network unreachable');
    });

    it('RPC range-limit rejection includes span info in the message', async () => {
      const { client } = makeClient();
      client.getBlockNumber.mockResolvedValue(100_000n);
      (client.getContractEvents as Mock).mockRejectedValueOnce(
        new Error('Invalid parameters: block range too large'),
      );

      await expect(
        fetchContractEventsChunks(client, { address: '0x1111', abi: [] }, 90_000n, 99_999n),
      ).rejects.toThrow('Providers answer -32602');
    });
  });

  describe('deterministic, no-overlap, no-gaps (S3)', () => {
    it('covers every block exactly once across chunks', async () => {
      const { client, calls, returnValues } = makeClient();
      // 451 blocks → 3 chunks (200, 200, 51)
      client.getBlockNumber.mockResolvedValue(450n);
      returnValues.push([]);
      await fetchContractEventsChunks(client, { address: '0x1111', abi: [] }, 0n, 450n);

      expect(calls.length).toBe(3);
      expect(calls[0]!.fromBlock).toBe(0n);
      expect(calls[0]!.toBlock).toBe(199n);
      expect(calls[1]!.fromBlock).toBe(200n);
      expect(calls[1]!.toBlock).toBe(399n);
      expect(calls[2]!.fromBlock).toBe(400n);
      expect(calls[2]!.toBlock).toBe(450n);

      // Verify no overlap and no gaps
      for (let i = 1; i < calls.length; i++) {
        expect(calls[i]!.fromBlock).toBe(calls[i - 1]!.toBlock + 1n);
      }
    });
  });
});
