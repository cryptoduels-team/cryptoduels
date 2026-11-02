import { createMockFn } from './mock-fn.js';
import type { MockRedisStore } from './mock-redis-store.js';

export function createLuaCommands(store: MockRedisStore) {
  const atomicAddPlayer = createMockFn(
    async (
      playerKey: string,
      induelKey: string,
      queueKey: string,
      joinedAt: string,
      tierId: string,
      gameType: string,
      address: string,
      _ttl: string,
    ): Promise<[number, number | string]> => {
      // Check if player already in THIS specific queue (ZSCORE equivalent).
      // Unlike EXISTS(playerKey), ZSCORE(queueKey, address) allows cross-tier
      // rejoin and rejoin after voluntary leave/match (PR7).
      if (!store.sortedSets.has(queueKey)) store.sortedSets.set(queueKey, new Map());
      const zset = store.sortedSets.get(queueKey) as Map<string, number>;
      if (zset.has(address)) return [0, 'ALREADY_IN_QUEUE'];
      if (store.sets.get(induelKey)?.has(address)) return [0, 'ALREADY_IN_DUEL'];
      zset.set(address, Number(joinedAt));
      if (!store.hashes.has(playerKey)) store.hashes.set(playerKey, new Map());
      const hash = store.hashes.get(playerKey) as Map<string, string>;
      hash.set('tierId', tierId);
      hash.set('gameType', gameType);
      hash.set('joinedAt', joinedAt);
      store.ttls.set(playerKey, Number(_ttl));
      const sorted = [...zset.entries()].sort((a, b) => a[1] - b[1]);
      const idx = sorted.findIndex((s) => s[0] === address);
      return [1, idx >= 0 ? idx + 1 : 1];
    },
  );

  const atomicRemovePlayer = createMockFn(
    async (
      queueKey: string,
      playerKey: string,
      graceKey: string,
      _address: string,
      disconnect: string,
      tierId: string,
      gameType: string,
      joinedAt: string,
    ): Promise<number> => {
      // ZREM from queue sorted set.
      const zset = store.sortedSets.get(queueKey);
      const removed = zset?.has(_address) ? 1 : 0;
      if (zset) zset.delete(_address);

      // DEL player hash.
      const playerDeleted = store.hashes.has(playerKey) ? 1 : 0;
      store.hashes.delete(playerKey);

      if (disconnect === '1') {
        // Grace period: save player's original position.
        // cjson.encode from Lua: tierId=number, gameType=number|null, joinedAt=number
        const gt = gameType === 'instant' ? null : Number(gameType);
        const graceData = JSON.stringify({
          tierId: Number(tierId),
          gameType: gt,
          joinedAt: Number(joinedAt),
        });
        store.strings.set(graceKey, graceData);
        store.ttls.set(graceKey, 15);
        return removed + playerDeleted + 1;
      }

      return removed + playerDeleted;
    },
  );

  const atomicPair = createMockFn(
    async (
      queueKey: string,
      induelKey: string,
      tierId: string,
      gameType: string,
      playerKeyPrefix: string,
      duelKeyPrefix: string,
      pendingKeyPrefix?: string,
      pendingTtlMs?: string,
      sweepKey?: string,
      nowMs?: string,
    ): Promise<string[]> => {
      const zset = store.sortedSets.get(queueKey);
      if (!zset || zset.size < 2) return [];
      const sorted = [...zset.entries()].sort((a, b) => a[1] - b[1]);
      const [addr1, score1] = sorted[0];
      const [addr2, score2] = sorted[1];
      zset.delete(addr1);
      zset.delete(addr2);
      if (!store.sets.has(induelKey)) store.sets.set(induelKey, new Set());
      store.sets.get(induelKey)?.add(addr1);
      store.sets.get(induelKey)?.add(addr2);
      store.strings.delete(`${playerKeyPrefix}${addr1}`);
      store.strings.delete(`${playerKeyPrefix}${addr2}`);
      store.hashes.delete(`${playerKeyPrefix}${addr1}`);
      store.hashes.delete(`${playerKeyPrefix}${addr2}`);
      for (const addr of [addr1, addr2]) {
        const duelKey = `${duelKeyPrefix}${addr}`;
        if (!store.hashes.has(duelKey)) store.hashes.set(duelKey, new Map());
        const duelHash = store.hashes.get(duelKey) as Map<string, string>;
        duelHash.set('partner', addr === addr1 ? addr2 : addr1);
        duelHash.set('tierId', tierId);
        duelHash.set('gameType', gameType);
      }
      // The real script writes the commit proposal and its sweep entry in the same
      // atomic step. The mock mirrors that, or the tests would pass with the
      // production script broken — which is exactly what the ARGV mismatch did.
      if (pendingKeyPrefix !== undefined) {
        for (const [addr, partner, score] of [
          [addr1, addr2, score1],
          [addr2, addr1, score2],
        ] as const) {
          const pendingKey = `${pendingKeyPrefix}${addr}`;
          store.hashes.set(
            pendingKey,
            new Map([
              ['partner', partner],
              ['tierId', tierId],
              ['gameType', gameType],
              ['role', addr === addr1 ? 'creator' : 'joiner'],
              ['roleSince', String(score)],
            ]),
          );
        }
        if (sweepKey !== undefined && nowMs !== undefined && pendingTtlMs !== undefined) {
          const member = [addr1, addr2, tierId, gameType, score1, score2].join(':');
          if (!store.sortedSets.has(sweepKey)) store.sortedSets.set(sweepKey, new Map());
          store.sortedSets.get(sweepKey)?.set(member, Number(nowMs) + Number(pendingTtlMs));
        }
      }
      return [addr1, String(score1), addr2, String(score2)];
    },
  );

  const atomicClearDuel = createMockFn(
    async (induelKey: string, addr: string, prefix: string): Promise<number> => {
      const duelKey = `${prefix}${addr}`;
      const partner = store.hashes.get(duelKey)?.get('partner');
      store.hashes.delete(duelKey);
      let removed = store.sets.get(induelKey)?.delete(addr) ? 1 : 0;
      if (partner && partner !== '') {
        store.hashes.delete(`${prefix}${partner}`);
        removed += store.sets.get(induelKey)?.delete(partner) ? 1 : 0;
      }
      return removed;
    },
  );

  return { atomicAddPlayer, atomicRemovePlayer, atomicPair, atomicClearDuel };
}
