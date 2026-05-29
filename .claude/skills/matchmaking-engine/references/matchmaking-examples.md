# Matchmaking Examples — CryptoDuels

> Codigo extendido y patrones avanzados. Cargar SOLO cuando estes implementando matchmaking concreto. Para overview y reglas, ver `../SKILL.md`.

> Verificado: 2026-05-29. ioredis 5.4.0, Redis 8.8 GA (2026-05-25). Cross-checked contra apps/worker/src/matchmaking/** (código real implementado). Redis 8.8: `INCREX` nativo (rate-limit atómico), nuevo Array type, `COUNT` aggregator en `ZUNION`/`ZINTER`. Redis 8.6: memoria reducida en sorted sets (unified score/value struct), `HOTKEYS` command.

---

## 1. ioredis Client Setup (best practice 2026)

```typescript
import { Redis } from 'ioredis';

export const redis = new Redis({
  host: process.env.REDIS_HOST,
  port: Number(process.env.REDIS_PORT) || 6379,
  password: process.env.REDIS_PASSWORD,

  // 2026 best practices
  commandTimeout: 3000,        // alineado con caching-strategies hermana
  maxRetriesPerRequest: 3,
  enableReadyCheck: true,
  lazyConnect: false,

  // Reconnect strategy
  retryStrategy: (times) => {
    const delay = Math.min(times * 200, 2000);
    return delay;
  },

  // Reconnect on READONLY (failover safety)
  reconnectOnError: (err) => {
    return err.message.includes('READONLY');
  },
});
```

---

## 2. defineCommand Pattern — Lua Scripts con TypeScript

Mejor practica 2026: registra el script una vez, ioredis cachea el SHA1 y usa `EVALSHA` automaticamente. Fallback a `EVAL` en `NOSCRIPT`.

```typescript
import { Redis } from 'ioredis';

// 1. Define los scripts en un objeto centralizado
export const MATCHMAKING_SCRIPTS = {
  atomicPair: {
    numberOfKeys: 1,
    lua: `
      local key = KEYS[1]
      local count = redis.call('ZCARD', key)
      if count < 2 then return {} end
      return redis.call('ZPOPMIN', key, 2)
    `,
  },

  releaseLock: {
    numberOfKeys: 1,
    lua: `
      if redis.call('GET', KEYS[1]) == ARGV[1] then
        return redis.call('DEL', KEYS[1])
      end
      return 0
    `,
  },

  // Atomic re-queue: acepta jugador solo si NO esta ya en otro queue/duelo
  safeRequeue: {
    numberOfKeys: 3, // queueKey, queueInfoKey, duelKey
    lua: `
      local queueKey = KEYS[1]
      local infoKey = KEYS[2]
      local duelKey = KEYS[3]
      local address = ARGV[1]
      local now = tonumber(ARGV[2])
      local gameType = ARGV[3]
      local tier = ARGV[4]

      -- Reject if player is already in a duel
      if redis.call('EXISTS', duelKey) == 1 then return 0 end

      -- Reject if player is already in another queue
      local existing = redis.call('HGET', infoKey, 'gameType')
      if existing then return 0 end

      redis.call('ZADD', queueKey, now, address)
      redis.call('HSET', infoKey, 'gameType', gameType, 'tierUsdc', tier, 'joinedAt', now)
      redis.call('EXPIRE', infoKey, 120)
      return 1
    `,
  },
} as const;

// 2. Registra todos en el cliente
export function registerMatchmakingScripts(redis: Redis): void {
  for (const [name, script] of Object.entries(MATCHMAKING_SCRIPTS)) {
    redis.defineCommand(name, script);
  }
}

// 3. TypeScript augmentation para autocomplete + safety
declare module 'ioredis' {
  interface RedisCommander<Context> {
    atomicPair(queueKey: string): Promise<string[]>;
    releaseLock(lockKey: string, token: string): Promise<number>;
    safeRequeue(
      queueKey: string,
      infoKey: string,
      duelKey: string,
      address: string,
      now: number,
      gameType: string,
      tier: number
    ): Promise<number>;
  }
}

// 4. Uso typesafe
export async function atomicPair(redis: Redis, gameType: string, tierUsdc: number) {
  const queueKey = `matchmaking:${gameType}:${tierUsdc}`;
  const result = await redis.atomicPair(queueKey);
  if (result.length < 4) return null;
  return [result[0], result[2]] as [string, string];
}
```

---

## 3. ZMPOP Multi-Tier Scan (Redis 7.0+)

Cuando tu tick recorre N tiers x M gameTypes, en lugar de N x M llamadas individuales puedes hacer **una sola** llamada `ZMPOP` que devuelve el primer queue no vacio.

```typescript
const TIERS_USDC = [1_000_000, 5_000_000, 10_000_000, 50_000_000];
const GAME_TYPES = ['coinflip', 'dice', 'higherLower'] as const;

async function scanTiersForPair(
  redis: Redis,
  gameType: typeof GAME_TYPES[number]
): Promise<{ tier: number; pair: [string, string] } | null> {
  // Build all keys for this gameType
  const keys = TIERS_USDC.map(tier => `matchmaking:${gameType}:${tier}`);

  // ZMPOP n key1 ... keyN MIN COUNT 2
  // Returns: [key, [[member1, score1], [member2, score2]]] | null
  const result = await redis.zmpop(keys.length, ...keys, 'MIN', 'COUNT', 2);
  if (!result) return null;

  const [matchedKey, members] = result;
  if (members.length < 2) {
    // Solo habia 1 jugador en ese queue. Lo re-encolamos.
    const [addr, score] = members[0];
    await redis.zadd(matchedKey, score, addr);
    return null;
  }

  const tier = Number(matchedKey.split(':').pop());
  return {
    tier,
    pair: [members[0][0], members[1][0]],
  };
}
```

**Trade-off**: solo extrae de UN queue por llamada (el primero no vacio). Si necesitas drenar todos en paralelo, sigue iterando — pero ahorra round-trips significativos cuando la mayoria de tiers estan vacios.

---

## 4. Composite Score — FIFO + Priority Aging (futuro)

Para juegos sin habilidad (coinflip/dados), FIFO puro es lo correcto. Pero si en el futuro queremos dar prioridad a jugadores que han esperado mucho:

```typescript
// Score = priority * 10^12 + timestamp
// priority: 0 (default) ... 9 (urgent — esperando >2 min)
function computeQueueScore(joinedAt: number, priorityBoost: number = 0): number {
  return priorityBoost * 1_000_000_000_000 + joinedAt;
}

// Periodicamente: bump priority de jugadores con espera larga
async function agePriority(redis: Redis, queueKey: string, ageThresholdMs: number) {
  const cutoff = Date.now() - ageThresholdMs;
  const old = await redis.zrange(queueKey, '-inf', cutoff, 'BYSCORE');
  for (const addr of old) {
    const currentScore = await redis.zscore(queueKey, addr);
    if (!currentScore) continue;
    const priority = Math.floor(Number(currentScore) / 1e12);
    if (priority < 9) {
      const newScore = computeQueueScore(Date.now(), priority + 1);
      // Lower score wins on ZPOPMIN — but priority increases score, so we'd want ZPOPMAX
      // Or: invert and use (9 - priority) so ZPOPMIN still picks highest priority first.
      await redis.zadd(queueKey, newScore, addr);
    }
  }
}
```

> NOTA: cambiar el scoring rompe FIFO simple. Para CryptoDuels MVP NO usar — manten timestamp puro. Documentado solo para referencia futura.

---

## 5. Skill-Based Matching para Chess (post-MVP)

CryptoDuels coinflip/dados son juegos de azar puro (50/50, sin habilidad). NO tiene sentido SBMM ahi. Pero **chess** (planeado post-MVP) sí requiere matchmaking por rating.

**Recomendacion 2026**: Glicko-2 (no TrueSkill — esta patentado por Microsoft).

```typescript
// Bucket por Glicko-2 rating + RD (rating deviation)
// Ratings tipicos: 800-2400. Buckets de 200 puntos.
function ratingBucket(rating: number): number {
  return Math.floor(Math.max(800, Math.min(2400, rating)) / 200);
}

// Queue key incluye bucket
function chessQueueKey(tier: number, rating: number, rd: number): string {
  const bucket = ratingBucket(rating);
  // Si RD es alto (jugador nuevo/inactivo), expandir busqueda
  const rdBand = rd > 200 ? 'wide' : 'tight';
  return `matchmaking:chess:${tier}:bucket-${bucket}:${rdBand}`;
}

// Pairing: intenta mismo bucket primero, expande si timeout
async function findChessOpponent(
  redis: Redis,
  player: { address: string; rating: number; rd: number },
  tier: number
) {
  const exactKey = chessQueueKey(tier, player.rating, player.rd);
  const exactPair = await redis.atomicPair(exactKey);
  if (exactPair.length >= 4) return [exactPair[0], exactPair[2]];

  // Expand: try adjacent buckets after 30s wait
  // ... ver chess-anti-cheat skill para detalles full
}
```

**Libreria recomendada**: `glicko-two` (npm) o port directo del paper de Glickman 2013. Evitar TrueSkill (patente Microsoft).

**Referencia academica**: Glicko-2 paper: http://www.glicko.net/glicko/glicko2.pdf — Mark Glickman, Boston University.

---

## 6. Pub/Sub para Notificaciones de Match

Alternativa al WS push directo: si tu worker corre en multiples replicas (Railway scale-out), Pub/Sub Redis permite notificar al replica que tiene la WS connection del jugador.

```typescript
// Worker A: hace el matchmaking, publica resultado
async function publishMatchEvent(redis: Redis, addr: string, payload: object) {
  await redis.publish(`player:${addr}:events`, JSON.stringify(payload));
}

// Worker B (que tiene la WS de addr): subscribed
const subscriber = new Redis(/* ... */);
await subscriber.psubscribe('player:*:events');
subscriber.on('pmessage', (pattern, channel, message) => {
  const addr = channel.split(':')[1];
  const ws = playerSessions.get(addr);
  if (ws?.readyState === WebSocket.OPEN) {
    ws.send(message);
  }
});
```

**Trade-off vs direct send**:
- Pro: scale-out friendly, desacopla matchmaking de WS layer
- Con: latencia extra (~1-2ms), dependes de Pub/Sub at-most-once delivery

Para MVP single-worker: NO necesario. Direct WS send es mas simple y rapido.

---

## 7. ZREMRANGEBYSCORE Cleanup Pattern

Cuando NO necesitas notificar a cada jugador removido (cleanup masivo en GC tick de baja prioridad):

```typescript
// Una llamada en lugar de ZRANGE + N x leaveQueue
async function massCleanupStale(redis: Redis, queueKey: string, ageMs: number) {
  const cutoff = Date.now() - ageMs;
  const removed = await redis.zremrangebyscore(queueKey, '-inf', cutoff);
  if (removed > 0) {
    logger.warn({ queueKey, removed }, 'Mass-cleaned stale queue entries (no notification)');
  }
  return removed;
}
```

NO usar para timeouts normales — pierdes la notificacion al jugador. Usar solo en GC periodico (ej. cada 5 min) para entradas claramente abandonadas (ej. >10 min sin pareo).

---

## 8. Testing Patterns (Vitest 4.1+)

```typescript
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Redis } from 'ioredis';

describe('atomicPair', () => {
  let redis: Redis;

  beforeEach(async () => {
    redis = new Redis({ /* test instance — usar ioredis-mock o testcontainers */ });
    registerMatchmakingScripts(redis);
    await redis.flushall();
  });

  it('returns null when queue has < 2 players', async () => {
    await redis.zadd('matchmaking:coinflip:1000000', Date.now(), '0xalice');
    const result = await atomicPair(redis, 'coinflip', 1000000);
    expect(result).toBeNull();
  });

  it('atomically pops two oldest players', async () => {
    const t0 = Date.now();
    await redis.zadd('matchmaking:coinflip:1000000', t0, '0xalice');
    await redis.zadd('matchmaking:coinflip:1000000', t0 + 100, '0xbob');
    await redis.zadd('matchmaking:coinflip:1000000', t0 + 200, '0xcarol');

    const pair = await atomicPair(redis, 'coinflip', 1000000);
    expect(pair).toEqual(['0xalice', '0xbob']);

    const remaining = await redis.zcard('matchmaking:coinflip:1000000');
    expect(remaining).toBe(1);
  });

  it('handles concurrent pair calls atomically', async () => {
    const t0 = Date.now();
    for (let i = 0; i < 10; i++) {
      await redis.zadd('matchmaking:coinflip:1000000', t0 + i, `0xplayer${i}`);
    }

    // 5 concurrent pair attempts — should produce 5 disjoint pairs
    const results = await Promise.all(
      Array.from({ length: 5 }, () => atomicPair(redis, 'coinflip', 1000000))
    );

    const allPlayers = results.flatMap(p => p ?? []);
    const unique = new Set(allPlayers);
    expect(unique.size).toBe(10); // no duplicates
  });
});
```

---

## 9. Redis Memory Encoding Notes

Sorted sets pequenos usan **listpack** encoding (compresso, O(N) operations). Al cruzar el threshold, switchean a **skiplist** (O(log N)) — esperable spike de memoria.

Defaults Redis 8.x:
- `zset-max-listpack-entries 128`
- `zset-max-listpack-value 64`

Si tu queue puede crecer mas alla de 128 jugadores en pico, considera pre-tunear via `CONFIG SET` para evitar el pico de transicion (o aceptarlo si tu deployment Redis tiene head-room).

```bash
# Inspeccionar encoding actual
redis-cli OBJECT ENCODING matchmaking:coinflip:1000000
# -> "listpack" o "skiplist"
```

---

## 11. Bot Fallback — Implementación completa de `handleBotOffer`

> Solo cargar al implementar el flujo de consentimiento de bot. Fuente de verdad: `SKILL.md` §16 + `docs/MATCHMAKING-CONSTITUTION.md` §1 propiedad #8.

```typescript
// Estado Redis del bot offer
const BOT_OFFER_TTL_MS = 30_000;
const BOT_OFFER_KEY = (addr: string) => `player:${addr}:bot-offer`;

// Llamar tras QUEUE_TIMEOUT — el jugador sigue conectado
async function offerBotMatch(
  redis: Redis,
  ws: WebSocket,
  address: string,
  gameType: GameType,
  tierUsdc: number
): Promise<void> {
  const offeredAt = Date.now();
  const expiresAt = offeredAt + BOT_OFFER_TTL_MS;

  await redis.hset(BOT_OFFER_KEY(address), { gameType, tierUsdc, offeredAt, expiresAt });
  await redis.pexpire(BOT_OFFER_KEY(address), BOT_OFFER_TTL_MS);

  ws.send(JSON.stringify({
    type: 'queue:bot_offered',
    gameType,
    tierUsdc,
    expiresIn: Math.floor(BOT_OFFER_TTL_MS / 1000),
  }));

  logger.info({ action: 'bot_offered', address, gameType, tierUsdc });
}

// Manejador de respuesta del cliente
async function handleBotAccepted(
  redis: Redis,
  address: string
): Promise<void> {
  const offerKey = BOT_OFFER_KEY(address);
  const offer = await redis.hgetall(offerKey);

  // Validar que la oferta existe y no expiró
  if (!offer.gameType || Date.now() > Number(offer.expiresAt)) {
    notifyPlayer(address, { type: 'queue:bot_offer_expired' });
    await redis.del(offerKey);
    return;
  }

  await redis.del(offerKey);

  // Re-encolar al humano contra BOT_ADDRESS
  const { gameType, tierUsdc } = offer;
  await joinQueue(redis, address, gameType as GameType, Number(tierUsdc));
  await joinQueue(redis, BOT_ADDRESS, gameType as GameType, Number(tierUsdc));

  // El tick normal recoge el par en el siguiente ciclo
  logger.info({ action: 'bot_accepted', address, gameType, tierUsdc });
}

// BOT_ADDRESS: EOA controlada por el operator, prefundada para escrow si aplica
// Definir en config: process.env.BOT_OPERATOR_ADDRESS
const BOT_ADDRESS = process.env.BOT_OPERATOR_ADDRESS as string;
```

**Notas de implementación:**
- `BOT_ADDRESS` necesita mutex propio igual que cualquier jugador: `acquirePlayerLock(redis, BOT_ADDRESS)`.
- Si hay múltiples humanos en timeout simultáneo, el bot puede estar "ocupado" (lock tomado). Serialización natural.
- El contrato puede necesitar lógica especial si el bot no paga escrow real — verificar con `docs/SPEC.md`.
- Tests: `bot.test.ts` (happy path + expired offer + lock contention) + `INV-Consent` `it.todo` en property tests.

---

## 13. Queue Join / Leave — Código de referencia

> Los patrones de datos reales usan `mm:` prefix y `tierId` (índice). Los ejemplos de abajo mantienen la lógica conceptual; adaptar keys al esquema real de `redis-queue.ts`.

```typescript
// Implementación conceptual — ver redis-queue.ts para versión de producción con atomicAddPlayer Lua
async function joinQueue(
  redis: Redis,
  address: string,
  tierId: number,
  gameType: GameType | undefined,
): Promise<void> {
  const queueKey = `mm:queue:${tierId}:${queueGameSuffix(gameType)}`;
  const playerKey = `mm:player:${address}`;
  const now = Date.now();
  // En producción: atomicAddPlayer Lua (ver redis-queue.ts) previene TOCTOU
  const pipe = redis.pipeline();
  pipe.zadd(queueKey, now, address);
  pipe.hset(playerKey, { tierId, gameType: queueGameSuffix(gameType), joinedAt: now });
  pipe.expire(playerKey, 600); // crash-recovery TTL
  await pipe.exec();
}

async function leaveQueue(redis: Redis, address: string): Promise<void> {
  const info = await redis.hgetall(`mm:player:${address}`);
  if (!info.tierId) return;
  const queueKey = `mm:queue:${info.tierId}:${info.gameType}`;
  const pipe = redis.pipeline();
  pipe.zrem(queueKey, address);
  pipe.del(`mm:player:${address}`);
  await pipe.exec();
}
```

---

## 14. Reconnect & Grace Period — Código de referencia

```typescript
// In-memory variant (MatchmakingQueue) — 15s grace via setTimeout
function onPlayerDisconnect(address: string, queue: MatchmakingQueue): void {
  queue.removePlayer(address as `0x${string}`, true); // disconnect=true → starts grace
}

function onPlayerReconnect(address: string, ws: WebSocket, queue: MatchmakingQueue): void {
  // addPlayer checks gracePeriod map, restores FIFO position if tier+gameType match
  // queue.ts#addPlayer: splice(insertAt, 0, entry) respeta índice original
}

// Redis variant: addPlayer lee mm:grace:{addr}, restaura joinedAt original
// Redis variant: clock-skew detection (GAP-9): if now < queue[0].joinedAt → insert at tail

async function restorePlayerContext(
  redis: Redis,
  address: string,
  ws: WebSocket,
): Promise<void> {
  const playerInfo = await redis.hgetall(`mm:player:${address}`);
  if (playerInfo.tierId) {
    ws.send(JSON.stringify({ type: 'QUEUE_RESTORED', tierId: Number(playerInfo.tierId), gameType: playerInfo.gameType }));
    return;
  }
  const duelInfo = await redis.hgetall(`mm:duel:${address}`);
  if (duelInfo.partner) {
    ws.send(JSON.stringify({ type: 'DUEL_ACTIVE', partner: duelInfo.partner, tierId: Number(duelInfo.tierId) }));
  }
}
```

---

## 15. Queue Stats — Código de referencia

```typescript
async function updateQueueStats(redis: Redis, tierId: number, gameType: GameType | undefined): Promise<void> {
  const queueKey = `mm:queue:${tierId}:${queueGameSuffix(gameType)}`;
  const statsKey = `matchmaking:stats:${tierId}:${queueGameSuffix(gameType)}`;
  const depth = await redis.zcard(queueKey);

  const oldest = await redis.zrange(queueKey, 0, 0, 'WITHSCORES');
  const oldestScore = oldest.length >= 2 ? parseInt(oldest[1]) : Date.now();
  const waitMs = Date.now() - oldestScore;

  await redis.hset(statsKey, { depth, maxWaitMs: waitMs, updatedAt: Date.now() });

  logger.info({
    action: 'queue_stats',
    tierId,
    gameType,
    depth,
    maxWaitMs: waitMs,
  });
}
```

---

## 12. Sources & Further Reading

- [Redis sorted sets docs](https://redis.io/docs/latest/develop/data-types/sorted-sets/) — official reference
- [ZRANGE command (replaces ZRANGEBYSCORE since 6.2)](https://redis.io/docs/latest/commands/zrange/)
- [ZMPOP command (Redis 7.0+)](https://redis.io/docs/latest/commands/zmpop/)
- [Build matchmaking with Redis (official tutorial)](https://redis.io/tutorials/matchmaking-and-game-session-state-with-redis/)
- [Redis 8.6 release notes](https://redis.io/docs/latest/operate/oss_and_stack/stack-with-enterprise/release-notes/redisce/redisos-8.6-release-notes/) — unified score/value struct, HOTKEYS
- [Redis 8.8 release notes — INCREX, Array type, COUNT aggregator](https://pbxscience.com/redis-8-8-released-native-array-type-new-commands-and-performance-improvements/) — 2026-05-25
- [ioredis.org — 2026](https://ioredis.org) — clustering, Sentinel, autopipelining
- [How to Build Matchmaking Systems with Redis (2026)](https://oneuptime.com/blog/post/2026-01-21-redis-matchmaking-systems/view)
- [Redis Sorted Sets Best Practices 2026 — Dragonfly](https://www.dragonflydb.io/guides/redis-sorted-sets-best-practices)
- [ioredis defineCommand docs](https://github.com/redis/ioredis#lua-scripting)
- [Glicko-2 paper (Glickman, BU)](http://www.glicko.net/glicko/glicko2.pdf) — for chess SBMM (post-MVP)
- [skillratings Rust library](https://github.com/atomflunder/skillratings) — Glicko-2 reference impl
