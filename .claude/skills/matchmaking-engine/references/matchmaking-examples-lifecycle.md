# Matchmaking Examples — Queue Lifecycle, Bot & Sources

> Continuación de `matchmaking-examples.md`. Cubre: bot fallback (§11), join/leave (§13), reconnect/grace (§14), queue stats (§15), y fuentes (§12).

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