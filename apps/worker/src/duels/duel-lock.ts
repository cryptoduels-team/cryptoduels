/**
 * Per-duel distributed lock for the VRF resolution path.
 *
 * Why this exists: the event processor is sequential *within* a worker, but the
 * worker runs on several instances. The per-process dedup set cannot see another
 * process's work, and the checkpoint is shared yet can be read by two instances
 * before either advances it — so both can hand the same `DuelResolved` to the
 * resolution path.
 *
 * What it is worth: the contract already refuses a second resolution
 * (`if (duel.status != DuelStatus.ACTIVE) revert DuelNotActive`), so this is not
 * what prevents a double payment. It prevents the wasted gas of a transaction
 * that was always going to revert, and the two instances drifting into different
 * local states.
 *
 * Never waits. A callback that cannot take the lock is a callback another
 * instance is already handling; blocking here would queue work behind a peer
 * that may be gone, and the TTL already covers that case.
 */
import { randomUUID } from 'node:crypto';
import type { Redis } from 'ioredis';

/** How long a holder may keep it before Redis reclaims it. A callback resolves
 * in milliseconds; this is the safety net for a crashed or wedged holder. */
export const DUEL_LOCK_TTL_MS = 10_000;

const LOCK_PREFIX = 'duel:resolution-lock:';

/**
 * Compare-and-delete in one round trip. A plain DEL would remove a lock that a
 * later holder acquired after our TTL expired, letting a third instance in.
 */
const RELEASE_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if current == ARGV[1] then
  redis.call('DEL', KEYS[1])
  return 1
end
return 0
`;

/** Redis key for one duel's resolution lock. */
export function duelLockKey(duelId: string): string {
  return `${LOCK_PREFIX}${duelId}`;
}

/**
 * Outcome of trying to take the lock.
 *
 * `held` and `error` are deliberately different. `held` means a peer is working
 * this duel and we should stand down. `error` means we could not tell — Redis is
 * down or refused the command — and the caller must keep going.
 *
 * That distinction is the whole safety argument: the contract already reverts a
 * second resolution, so this lock is an optimisation that saves a transaction
 * doomed to fail. Failing closed on it would trade that saving for a duel that
 * never resolves, which is worse in every direction — a stuck duel means frozen
 * funds, and the guard it would be protecting is already enforced on-chain.
 */
export type DuelLockResult =
  | { readonly status: 'acquired'; readonly token: string }
  | { readonly status: 'held' }
  | { readonly status: 'error'; readonly error: unknown };

/**
 * Try to take the lock. Never waits and never throws: a callback that cannot
 * take it is one a peer is handling, and a callback that cannot even ask must
 * still run (see DuelLockResult).
 */
export async function acquireDuelLock(
  duelId: string,
  redis: Redis,
  ttlMs: number = DUEL_LOCK_TTL_MS,
): Promise<DuelLockResult> {
  const token = randomUUID();
  try {
    // ioredis typing does not model the NX+PX spread — same cast the bot-recovery
    // lock uses, for the same reason.
    const result = await (
      redis as unknown as { set(k: string, v: string, ...opts: string[]): Promise<string | null> }
    ).set(duelLockKey(duelId), token, 'NX', 'PX', String(ttlMs));
    return result === 'OK' ? { status: 'acquired', token } : { status: 'held' };
  } catch (error) {
    return { status: 'error', error };
  }
}

/** Release the lock only if we still hold it. */
export async function releaseDuelLock(
  duelId: string,
  redis: Redis,
  token: string,
): Promise<boolean> {
  const released = await (
    redis as unknown as {
      eval(script: string, numKeys: number, ...args: string[]): Promise<unknown>;
    }
  ).eval(RELEASE_SCRIPT, 1, duelLockKey(duelId), token);
  return Number(released) === 1;
}
