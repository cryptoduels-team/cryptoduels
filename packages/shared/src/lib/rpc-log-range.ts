import type { PublicClient } from 'viem';

/**
 * Keeping `eth_getLogs` inside the range a provider will answer.
 *
 * Why this lives in `shared` and not in one app: the same provider rule applies to
 * every consumer in this repository — the worker's event listener, the browser's
 * result verification, and the E2E harness's own wait loops. Three copies of a
 * measured limit is three chances to get one of them wrong, and the failure mode is
 * silent: a range request that is refused looks like "the event never happened",
 * which for a duel means a player never sees their result.
 *
 * The limit, measured 2026-10-25 against both Ronin Saigon endpoints this project
 * uses (the Skymavis api-gateway and saigon-testnet.roninchain.com):
 *
 *   - 199 blocks span (200 inclusive): accepted
 *   - 200 blocks span (201 inclusive): rejected with -32602 "Invalid params"
 *
 * Provider documentation describes the same rule as ordinary practice rather than a
 * Ronin quirk: Chainstack's "Understanding eth_getLogs limitations" (modified
 * 2026-09-27) says ranges are capped and that some chains enforce a hard client-level
 * limit and return an error past it, with pagination as the answer; Blockmachine
 * documents wider-than-limit ranges being refused with -32602 before routing; and the
 * Geth/BSC lineage Ronin forks from implements a range limit that returns the same
 * code. So `-32602` on a log query means "your range is too wide", not "viem is
 * broken" — which is what made this expensive to diagnose once already.
 */
export const MAX_BLOCKS_INCLUSIVE = 200n;

/** Largest span (toBlock - fromBlock) a single request may ask for. */
const MAX_SPAN = MAX_BLOCKS_INCLUSIVE - 1n;

/** Error carrying the range that was attempted, when a chunk is still refused. */
function buildRangeError(fromBlock: bigint, toBlock: bigint): Error {
  return new Error(
    `RPC rejected block range ${fromBlock}..${toBlock} (span ${toBlock - fromBlock}). ` +
      `Providers answer -32602 past ${MAX_BLOCKS_INCLUSIVE} inclusive blocks; ` +
      `${MAX_BLOCKS_INCLUSIVE - 1n} is what this helper guarantees.`,
  );
}

/** The subset of a `getContractEvents` call this helper forwards unchanged. */
export interface ChunkedEventFilter {
  readonly address: `0x${string}`;
  readonly abi: readonly unknown[];
  readonly eventName?: string;
  readonly args?: Record<string, unknown>;
}

/**
 * Fetch contract events across a block range larger than the provider will answer,
 * by requesting windows of at most `MAX_BLOCKS_INCLUSIVE` blocks and aggregating.
 *
 * `TLog` lets a typed caller keep viem's inferred log shape instead of collapsing to
 * `unknown`; callers that then re-decode the logs themselves may leave it default.
 *
 * Coverage is preserved exactly: `fromBlock..toBlock` is walked in consecutive
 * windows with no gap and no overlap. `toBlock` may be `'latest'`, resolved to a
 * concrete number first, so every window is a bounded range and none is
 * `fromBlock..latest` — the shape that gets refused.
 *
 * @fail-closed Any chunk error propagates, so a caller can never mistake an
 * unreachable RPC for "the event did not happen". A chunk with zero logs is not an
 * error. If a window is still refused, the message names the range attempted.
 */
export async function fetchContractEventsChunks<TLog = unknown>(
  client: PublicClient,
  filter: ChunkedEventFilter,
  fromBlock: bigint,
  toBlock: bigint | 'latest',
): Promise<TLog[]> {
  const head = toBlock === 'latest' ? await client.getBlockNumber() : BigInt(toBlock);

  if (fromBlock > head) return [];

  const logs: TLog[] = [];
  for (let cursor = fromBlock; cursor <= head; ) {
    // Two windows that could be asked for: the remaining range, or the biggest
    // window the provider accepts.
    const chunkEnd = head - cursor > MAX_SPAN ? cursor + MAX_SPAN : head;

    try {
      const page = await client.getContractEvents({
        ...filter,
        fromBlock: cursor,
        toBlock: chunkEnd,
      });
      for (const log of page) logs.push(log as TLog);
    } catch (err) {
      if (err instanceof Error && err.message.includes('Invalid parameters')) {
        throw buildRangeError(cursor, chunkEnd);
      }
      throw err;
    }

    cursor = chunkEnd + 1n;
  }

  return logs;
}
