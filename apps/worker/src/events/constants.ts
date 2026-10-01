/**
 * Chunk sizes for eth_getLogs — configurable via env, Ronin-specific limits.
 *
 * Ronin RPC providers cap eth_getLogs range at 200 blocks.
 * Both pre- and post-L2 chunks use 200, tunable via RONIN_MAX_BLOCK_RANGE_*.
 */

/** Default chunk size for eth_getLogs. Overridable via env for tuning. */
export const CHUNK_SIZE = Number(process.env.RONIN_MAX_BLOCK_RANGE ?? '200');

export const CHUNK_PRE_L2 = Number(process.env.RONIN_MAX_BLOCK_RANGE_PRE_L2 ?? CHUNK_SIZE);
export const CHUNK_POST_L2 = Number(process.env.RONIN_MAX_BLOCK_RANGE_POST_L2 ?? CHUNK_SIZE);

// Ronin L2 hardfork block — pre-L2 (single-block) vs post-L2 (OP Stack)
// have different eth_getLogs performance characteristics.
const HARDFORK_BLOCK_MAINNET = 55_577_490n;
const HARDFORK_BLOCK_SAIGON = 45_528_550n;

/** Resolve the hardfork block for the current chain. */
export function resolveHardforkBlock(): bigint {
  const chainId = Number(process.env.CHAIN_ID ?? 202601);
  return chainId === 2020 ? HARDFORK_BLOCK_MAINNET : HARDFORK_BLOCK_SAIGON;
}
