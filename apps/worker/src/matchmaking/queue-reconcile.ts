/**
 * Matchmaking queue reconciliation — removes players stuck in the Redis queue
 * who are already in an on-chain duel (inDuel === true), and removes players the
 * Redis set still calls "in a duel" when the chain says they are not.
 *
 * Called once at startup after event replay to clean up state desync that can
 * occur when the worker crashes between the on-chain createDuel tx confirmation
 * and the Redis PLAYER_KEY deletion. The Lua atomic pair marks both players as
 * inDuel on-chain; if the worker crashes before it can delete the Redis
 * mm:player:{addr} hash, the player remains visible in the queue.
 *
 * The inDuel set gets the same treatment, and it is not optional. That set is
 * only ever added to when a pair is made and removed from when a duel ends, so
 * anything left in it is a promise the worker cannot keep: the player cannot
 * queue again, and the bot refuses to play ("bot:stale_induel_retries_exhausted").
 * A missed resolution event, or a worker that lost its in-memory duel state
 * across a restart, leaves the entry behind forever. This function is the only
 * thing that ever removes it.
 *
 * Graceful degradation: if the RPC read for any address fails, that address is
 * skipped and the worker continues — never crash.
 *
 * Also works with in-memory queues: iterates the queues map and checks
 * on-chain inDuel for each queued address.
 */

import type { Redis } from 'ioredis';
import type { PublicClient } from 'viem';
import type { IMatchmakingQueue } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import { vaultAbi } from '../operator/abi.js';
import { INDUEL_KEY, PREFIX } from './redis-queue-keys.js';

/** Maximum on-chain reads per reconciliation cycle to avoid RPC spam. */
const MAX_ADDRESSES_PER_CYCLE = 200;

/**
 * Remove addresses the chain says are not in a duel but Redis still lists as in one.
 *
 * Read one at a time and in parallel-bounded batches: the chain is the authority
 * for whether a duel exists, and a stale entry here locks a player out of the
 * queue permanently.
 */
async function reconcileInDuelSet(
  redis: Redis,
  publicClient: PublicClient,
  vaultAddress: `0x${string}`,
): Promise<{ cleared: number; errors: number }> {
  let cleared = 0;
  let errors = 0;

  let members: string[] = [];
  try {
    members = await redis.smembers(INDUEL_KEY);
  } catch (err) {
    logger.warn('reconcile:mm:induel_read_failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    return { cleared: 0, errors: 1 };
  }

  if (members.length === 0) return { cleared: 0, errors: 0 };

  for (const addr of members) {
    if (!addr?.startsWith('0x')) continue;
    try {
      const onChainInDuel = await publicClient.readContract({
        address: vaultAddress,
        abi: vaultAbi,
        functionName: 'inDuel',
        args: [addr as `0x${string}`],
      });
      if (!onChainInDuel) {
        // The chain is the authority: no duel means the set is lying.
        await redis.srem(INDUEL_KEY, addr);
        cleared++;
        logger.info('reconcile:mm:induel_stale_cleared', { address: addr });
      }
    } catch (err) {
      errors++;
      logger.warn('reconcile:mm:induel_rpc_error_skip', {
        address: addr,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return { cleared, errors };
}

/**
 * Reconcile the Redis matchmaking queue with on-chain inDuel state.
 *
 * Collects all queued addresses from the Redis backend, checks each one's
 * on-chain inDuel status, and removes any player from the queue who is
 * already in an on-chain duel.
 *
 * RPC failure is graceful: each address is checked individually, failures
 * are logged, and the worker continues. The next startup cycle will retry
 * the skipped addresses.
 *
 * @param matchmaking - The matchmaking queue instance (must be Redis-backed).
 * @param redis - The Redis client for scanning mm:player:* keys.
 * @param publicClient - Viem public client for on-chain inDuel reads.
 * @param vaultAddress - Vault contract address.
 */
export async function reconcileQueues(
  matchmaking: IMatchmakingQueue,
  redis: Redis,
  publicClient: PublicClient,
  vaultAddress: `0x${string}`,
): Promise<{ scanned: number; mismatches: number; errors: number }> {
  logger.info('reconcile:mm:scan:start', {
    vault: `${vaultAddress.slice(0, 10)}...`,
  });

  // Collect all queued addresses via SCAN mm:player:* keys.
  const queuedAddresses = new Set<string>();
  let cursor = '0';

  do {
    try {
      const [nextCursor, keys] = (await redis.scan(
        cursor,
        'MATCH',
        `${PREFIX}:player:*`,
        'COUNT',
        100,
      )) as [string, string[]];

      for (const key of keys) {
        // Extract address from key: cryptoduels:mm:player:{addr}
        const addr = key.replace(`${PREFIX}:player:`, '');
        if (addr?.startsWith('0x')) {
          queuedAddresses.add(addr);
        }
      }
      cursor = nextCursor;
    } catch {
      // Graceful degradation: skip this scan batch
      break;
    }
  } while (cursor !== '0');

  // The inDuel set is reconciled first and unconditionally. It used to be skipped
  // whenever the queue was empty, which is exactly when a stale entry hurts most:
  // the queue looks healthy, so nothing looks wrong, and the one address in the
  // set is locked out of the platform with no visible cause.
  const induel = await reconcileInDuelSet(redis, publicClient, vaultAddress);
  if (induel.cleared > 0 || induel.errors > 0) {
    logger.info('reconcile:mm:induel_scan:complete', {
      cleared: induel.cleared,
      errors: induel.errors,
    });
  }

  // For in-memory queues: no reconciliation needed (ephemeral, lost on restart).
  if (queuedAddresses.size === 0) {
    logger.info('reconcile:mm:skip', { reason: 'no_queued_addresses' });
    return { scanned: 0, mismatches: 0, errors: induel.errors };
  }

  const addrs = [...queuedAddresses].slice(0, MAX_ADDRESSES_PER_CYCLE);
  let scanned = 0;
  let mismatches = 0;
  let errors = 0;

  for (const addr of addrs) {
    try {
      const onChainInDuel = await publicClient.readContract({
        address: vaultAddress,
        abi: vaultAbi,
        functionName: 'inDuel',
        args: [addr as `0x${string}`],
      });

      scanned++;

      if (onChainInDuel) {
        // Player is on-chain in a duel but still in the Redis queue — desync.
        const removed = await matchmaking.removePlayer(addr as `0x${string}`);
        if (removed) {
          mismatches++;
          logger.info('reconcile:mm:mismatch_cleared', {
            address: addr,
            onChainInDuel: true,
          });
        }
      }
    } catch (err) {
      errors++;
      logger.warn('reconcile:mm:rpc_error_skip', {
        address: addr,
        error: err instanceof Error ? err.message : String(err),
      });
      // Skip this address — next cycle will retry
    }
  }

  logger.info('reconcile:mm:scan:complete', {
    queued: queuedAddresses.size,
    checked: scanned,
    mismatches,
    errors,
  });

  return { scanned, mismatches, errors };
}
