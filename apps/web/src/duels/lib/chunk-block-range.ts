import type { PublicClient } from 'viem';

/**
 * Maximum inclusive blocks per eth_getLogs / getContractEvents request.
 *
 * Measured 2026-10-25 against the Ronin Saigon endpoints this app actually uses
 * (the Skymavis api-gateway and saigon-testnet.roninchain.com):
 *   - span 199 (200 blocks inclusive): accepted
 *   - span 200 (201 blocks inclusive): rejected with -32602 "Invalid params"
 * Both endpoints refused 1000-block ranges, so this is a provider rule, not a
 * quirk of one gateway.
 *
 * Keep (toBlock - fromBlock) <= 199.
 */
const MAX_BLOCKS_INCLUSIVE = 200n;

/** Error thrown when a chunk request itself fails the RPC limit. */
function buildRangeError(span: bigint, fromBlock: bigint, toBlock: bigint): Error {
  return new Error(
    `RPC rejected block range: span ${span} exceeds ${MAX_BLOCKS_INCLUSIVE - 1n} (from ${fromBlock} to ${toBlock})`,
  );
}

/**
 * Fetch contract events over a block range that may exceed the RPC limit,
 * by splitting it into chunks of at most MAX_BLOCKS_INCLUSIVE blocks
 * (inclusive) and aggregating results.
 *
 * @param client  - viem PublicClient.
 * @param opts    - options forwarded to `getContractEvents` for each chunk.
 * @param fromBlock - starting block.
 * @param toBlock   - ending block ('latest', a number, or a bigint).
 * @returns All matching events from all chunks, in block order.
 *
 * Errors from individual chunks are propagated (fail-closed); a chunk that
 * returns zero logs is not an error.  If *any* chunk raises, the whole
 * promise rejects immediately so the caller never swallows a bad state.
 */
export async function fetchContractEventsChunks(
  client: PublicClient,
  opts: {
    address: `0x${string}`;
    abi: readonly unknown[];
    eventName?: string;
    args?: Record<string, unknown>;
  },
  fromBlock: bigint,
  toBlock: bigint | 'latest',
): Promise<unknown[]> {
  // Resolve toBlock to a concrete number if possible, so we can compute spans.
  const toBlockNumber = toBlock === 'latest' ? await client.getBlockNumber() : BigInt(toBlock);

  if (fromBlock > toBlockNumber) {
    // Range is entirely in the future (or same block) — nothing to query.
    return [];
  }

  const allLogs: unknown[] = [];
  let cursor = fromBlock;

  while (cursor <= toBlockNumber) {
    const span = toBlockNumber - cursor;

    // If the remaining span exceeds MAX_BLOCKS_INCLUSIVE - 1, cut the window.
    const maxSpan = MAX_BLOCKS_INCLUSIVE - 1n; // 199
    let chunkEnd: bigint;
    if (span >= maxSpan) {
      chunkEnd = cursor + maxSpan; // cursor..cursor+199 = 200 inclusive
    } else {
      chunkEnd = toBlockNumber;
    }

    try {
      const logs = await client.getContractEvents({
        ...opts,
        fromBlock: cursor,
        toBlock: chunkEnd,
      });
      // Spread the result into our mutable array (viem returns ReadonlyArray)
      allLogs.push(...logs);
    } catch (err) {
      // Any error from a chunk propagates immediately — fail-closed.
      // If this is a range-limit rejection, include span info.
      if (err instanceof Error && err.message.includes('Invalid parameters')) {
        const spanValue = chunkEnd - cursor;
        throw buildRangeError(spanValue, cursor, chunkEnd);
      }
      throw err;
    }

    cursor = chunkEnd + 1n;
  }

  return allLogs;
}
