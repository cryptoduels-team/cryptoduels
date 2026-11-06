/**
 * Lua-backed atomic operations for BDD mock Redis.
 */
import type { BDDMockRedisStore } from './bdd-mock-redis-store.js';

export function cmdAtomicAddPlayer(
  store: BDDMockRedisStore,
  _playerKey: string,
  _induelKey: string,
  queueKey: string,
  joinedAt: string,
  tierId: string,
  gameType: string,
  address: string,
  _ttl: string,
): [number, number | string] {
  // Check if player already in queue
  if (!store.sortedSets.has(queueKey)) store.sortedSets.set(queueKey, new Map());
  const zset = store.sortedSets.get(queueKey)!;

  // Check if already in queue (by address)
  for (const [member] of zset) {
    if (member === address) {
      return [0, 'ALREADY_IN_QUEUE'];
    }
  }

  const position = zset.size + 1;
  // Store by address as key in sorted set (member = address, score = joinedAt)
  zset.set(address, Number(joinedAt));

  // Store player info hash (PLAYER_KEY)
  const playerHashKey = `cryptoduels:mm:player:${address}`;
  if (!store.hashes.has(playerHashKey)) store.hashes.set(playerHashKey, new Map());
  const hash = store.hashes.get(playerHashKey)!;
  hash.set('tierId', String(tierId));
  hash.set('gameType', gameType);
  hash.set('joinedAt', joinedAt);

  return [1, position];
}

export function cmdAtomicPair(
  store: BDDMockRedisStore,
  queueKey: string,
  induelKey: string,
  playerKeyPrefix: string,
  duelKeyPrefix: string,
): string[] | null {
  const zset = store.sortedSets.get(queueKey);
  if (!zset || zset.size < 2) return null;
  const entries = [...zset.entries()].sort((a, b) => a[1] - b[1]);
  const p1 = entries[0];
  const p2 = entries[1];
  zset.delete(p1[0]);
  zset.delete(p2[0]);
  const addr1 = p1[0].split(':')[0];
  const addr2 = p2[0].split(':')[0];

  // SADD to induel set
  if (!store.sets.has(induelKey)) store.sets.set(induelKey, new Set());
  store.sets.get(induelKey)!.add(addr1);
  store.sets.get(induelKey)!.add(addr2);

  // DEL PLAYER_KEYs
  store.hashes.delete(`${playerKeyPrefix}${addr1}`);
  store.hashes.delete(`${playerKeyPrefix}${addr2}`);

  // HSET DUEL_KEYs with partner reference
  const duelKey1 = `${duelKeyPrefix}${addr1}`;
  const duelKey2 = `${duelKeyPrefix}${addr2}`;
  if (!store.hashes.has(duelKey1)) store.hashes.set(duelKey1, new Map());
  if (!store.hashes.has(duelKey2)) store.hashes.set(duelKey2, new Map());
  store.hashes.get(duelKey1)!.set('partner', addr2);
  store.hashes.get(duelKey2)!.set('partner', addr1);

  return [addr1, String(p1[1]), addr2, String(p2[1])];
}

export function cmdAtomicClearDuel(
  store: BDDMockRedisStore,
  induelKey: string,
  address: string,
  duelKeyPrefix: string,
): number {
  // SREM from induel set
  const induelSet = store.sets.get(induelKey);
  let count = 0;
  if (induelSet?.delete(address)) count++;

  // Get partner from duel hash to release both sides
  const duelKey = `${duelKeyPrefix}${address}`;
  const duelHash = store.hashes.get(duelKey);
  if (duelHash) {
    const partner = duelHash.get('partner');
    if (partner) {
      induelSet?.delete(partner);
      store.hashes.delete(`${duelKeyPrefix}${partner}`);
    }
    store.hashes.delete(duelKey);
    count++;
  }

  return count;
}

/**
 * Mirror of `lua/atomic-remove.lua`: ZREM the queue entry, DEL the player hash,
 * and on a disconnect also SETEX the grace key.
 *
 * The argument order matches the TypeScript call site exactly — that order has
 * already caused one production bug (see the comment in the Lua file), so it is
 * copied from the caller rather than invented here.
 *
 * Returns the number of keys deleted/modified, as the script does.
 */
export function cmdAtomicRemovePlayer(
  store: BDDMockRedisStore,
  queueKey: string,
  playerKey: string,
  graceKey: string,
  address: string,
  disconnect: string,
  tierId: string,
  gameType: string,
  joinedAt: string,
  graceTtl: string,
): number {
  const zset = store.sortedSets.get(queueKey);
  let removed = zset?.delete(address) ? 1 : 0;

  if (store.hashes.delete(playerKey)) removed++;

  if (disconnect === '1') {
    // Instant games carry no numeric gameType; the Lua encodes JSON null.
    const graceData = JSON.stringify({
      tierId: Number(tierId),
      gameType: gameType === 'instant' ? null : Number(gameType),
      joinedAt: Number(joinedAt),
    });
    store.strings.set(graceKey, graceData);
    store.ttls.set(graceKey, Number(graceTtl));
    removed++;
  }

  return removed;
}
