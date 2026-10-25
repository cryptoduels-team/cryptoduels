import type { PublicClient } from 'viem';
import { VAULT_ADDRESS } from '@/contracts/addresses';
import { vaultAbi } from '@/contracts/vault-abi';

/**
 * Bounding the block range the polling fallback scans for `DuelResolved`.
 *
 * Two facts decide this, and neither is a guess:
 *
 * 1. A provider rejects a range wider than 200 blocks inclusive. Measured
 *    2026-10-25 against both Ronin Saigon endpoints this app uses; the response is
 *    `-32602 Invalid params`, which reads like a client bug and is not. Provider
 *    documentation describes the same rule as ordinary practice, with pagination as
 *    the answer.
 * 2. A duel can only be resolved between the block it was created and the block its
 *    expiration window ends — after that the contract will not accept a resolution,
 *    so no amount of scanning finds a `DuelResolved`. That bound is read from the
 *    contract itself (`duelExpirationBlocks`), not hardcoded here.
 *
 * Together they say: scan the duel's own lifetime, and re-scan it on every poll.
 * Re-scanning a few hundred blocks costs two requests and is what keeps a resolution
 * that arrives *later* inside the covered range — a cursor that only walks backwards
 * would declare a window finished while the event was still to come.
 */

/**
 * Blocks one poll is allowed to ask for. 400 = two of the 200-block requests the RPC
 * accepts, so a poll is at most a head read plus two log queries for a player,
 * whatever the chain's age. The on-chain expiration window is 300 blocks, so the
 * duel's whole lifetime fits in one poll.
 */
export const MAX_BLOCKS_PER_POLL = 400n;

/** The block range in which a duel's `DuelResolved` can exist. */
export interface DuelScanWindow {
  /** First block that could contain the event: the duel's creation block. */
  readonly start: bigint;
  /**
   * Last block that could contain it: creation + the contract's own window.
   *
   * `null` means "no known ceiling" — the fallback when the duel's window could not
   * be read from the chain, where the head is as far as we dare to look.
   */
  readonly end: bigint | null;
}

/**
 * Read the duel's own resolvable window from the chain.
 *
 * Returns null when the reads fail. The caller must then fall back to a wide lookback
 * rather than a narrow one: this decides whether a player sees their result, and
 * losing that event is worse than paying for extra blocks.
 */
export async function readDuelScanWindow(
  client: PublicClient,
  duelId: bigint,
): Promise<DuelScanWindow | null> {
  try {
    const [duel, expirationBlocks] = await Promise.all([
      client.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'duels',
        args: [duelId],
      }),
      client.readContract({
        address: VAULT_ADDRESS,
        abi: vaultAbi,
        functionName: 'duelExpirationBlocks',
      }),
    ]);
    // `createdBlock` is index 6 of the on-chain Duel struct — the same tuple the ABI
    // gate keeps pinned by field name, so a reordered contract cannot drift into here.
    const createdBlock = (duel as readonly unknown[])[6] as bigint;
    if (typeof createdBlock !== 'bigint' || typeof expirationBlocks !== 'bigint') {
      return null;
    }
    return { start: createdBlock, end: createdBlock + expirationBlocks };
  } catch {
    return null;
  }
}

/**
 * Decide which blocks this poll should scan.
 *
 * Returns null only when the range cannot exist yet (a creation block ahead of the
 * head), never because a previous poll already looked: the same window is scanned
 * again on purpose, so a resolution emitted after the last poll is still seen.
 *
 * If the window is wider than one poll's slice, the newest slice wins. Covering
 * recent blocks is what a player watching a live duel needs; a resolution that is
 * already historic is fetched by the resolver path, which reads the duel directly.
 */
export function planScanRange(params: {
  head: bigint;
  window: DuelScanWindow;
  /**
   * Blocks this poll may ask for. Defaults to the bounded slice. The degraded path
   * passes its whole lookback instead: when the duel's lifetime is unknown, covering
   * the range matters more than the request count, and that is the one case where
   * paying for blocks is the cheap option.
   */
  maxBlocks?: bigint;
}): { from: bigint; to: bigint } | null {
  const { head, window } = params;
  const slice = params.maxBlocks ?? MAX_BLOCKS_PER_POLL;

  // The newest block worth looking at: the chain head, or the end of the duel's
  // resolvable window once the head has passed it.
  const newest = window.end === null || head < window.end ? head : window.end;

  if (newest < window.start) return null;

  const span = newest - window.start + 1n;
  if (span <= slice) return { from: window.start, to: newest };

  return { from: newest - slice + 1n, to: newest };
}
