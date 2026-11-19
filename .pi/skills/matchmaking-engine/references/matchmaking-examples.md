# Matchmaking Examples — CryptoDuels

> Codigo extendido y patrones avanzados. Cargar SOLO cuando estes implementando matchmaking concreto. Para overview y reglas, ver `../SKILL.md`.

> Verificado: 2026-11-17. ioredis v6.0.0 (2026-07-31, stable; `6.1.0-beta.1` no se adopta). Redis server 8.10.3 (piso de seguridad; [release](https://github.com/redis/redis/releases/tag/8.10.3)). p-limit 7.3.3. `ioredis-mock` deprecated: tests con `vi.fn()` factories + testcontainers ([registry](https://registry.npmjs.org/ioredis-mock)). Keys reales: `apps/worker/src/matchmaking/redis-queue-keys.ts`.

---

## 1. ioredis Client Setup (best practice 2026)

```typescript
import { Redis } from 'ioredis';

export const redis = new Redis({
  host: process.env.REDIS_HOST,
  port: Number(process.env.REDIS_PORT) || 6379,
  password: process.env.REDIS_PASSWORD,

  // 2026 best practices (ioredis v6.0.0+)
  commandTimeout: 3000,        // alineado con caching-strategies hermana
  maxRetriesPerRequest: 3,
  enableReadyCheck: true,
  lazyConnect: false,

  // RESP3 by default en v6 — usar protocol: 2 para RESP2 legacy
  // replyMapping: "legacy" (default) → shapes v5/RESP2
  // replyMapping: "resp3" → maps como objetos, doubles como numbers
  // protocol: 3, replyMapping: "resp3",  // descomentar si necesitas RESP3 shapes

  // stringNumbers: true — serializar large integers en notacion decimal (#2136)
  stringNumbers: true,

  // scaleReads: 'replicas' — auto-routing de lecturas a replicas en Cluster/Replication (ioredis v5.9+)
  // scaleReads: 'replicas',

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

Los scripts reales viven en `apps/worker/src/matchmaking/`: `lua/atomic-pair.lua`, `lua/atomic-remove.lua`, `redis-queue-lua.ts` (add/clear inline) y `requeue-pair.ts`. `redis-queue-commands.ts` los registra una vez por cliente (`ensureCommandsRegistered`, `WeakSet`) — no los redefinas aqui ni en otro modulo.

Contratos (firma exacta en `RedisWithMatchmakingCommands`):

| Comando | KEYS | ARGV | Devuelve |
|---|---|---|---|
| `atomicAddPlayer` | playerHash, induel, queue | joinedAt, tierId, gameType(suffix), addr, ttl | `[1, position]` o `[0, 'ALREADY_IN_QUEUE'/'ALREADY_IN_DUEL']` |
| `atomicPair` | queue, induel | tierId, gameType, playerPfx, duelPfx, pendingPfx, pendingTtlMs, sweepKey, nowMs | `[addr1, score1, addr2, score2]` o `[]` |
| `atomicClearDuel` | induel | addr, duelPfx | removed count |
| `atomicRemovePlayer` | queue, playerHash, grace | addr, disconnect('1'/'0'), tierId, gameType, joinedAt, graceTtl | removed count |

```typescript
// redis-queue-commands.ts (resumen)
import { ATOMIC_PAIR_LUA, ATOMIC_PAIR_NUM_KEYS } from './redis-queue-lua.js';

const commandsRegistered = new WeakSet<Redis>();

export function ensureCommandsRegistered(redis: Redis): RedisWithMatchmakingCommands {
  if (!commandsRegistered.has(redis)) {
    redis.defineCommand('atomicPair', { numberOfKeys: ATOMIC_PAIR_NUM_KEYS, lua: ATOMIC_PAIR_LUA });
    // atomicAddPlayer / atomicClearDuel / atomicRemovePlayer: idem
    commandsRegistered.add(redis);
  }
  return redis as RedisWithMatchmakingCommands;
}
```

Por que `EVALSHA`: ioredis cachea el SHA1 tras la primera ejecucion; en `NOSCRIPT` (SCRIPT FLUSH o Redis reiniciado) cae a `EVAL` y recarga. `atomic-pair.lua` se lee de disco con `readFileSync` para poder diffearlo sin tocar TS.

**No inventes un comando `releaseLock`**: el release del mutex es un `eval` inline en `infra/player-mutex.ts` (SKILL.md §4).

---

## 3. ZMPOP Multi-Tier Scan (Redis 7.0+)

Cuando tu tick recorre N tiers x M gameTypes, en lugar de N x M llamadas individuales puedes hacer **una sola** llamada `ZMPOP` que devuelve el primer queue no vacio.

```typescript
const TIERS_USDC = [1, 5, 10, 50]; // tier ids en USDC enteros, no 6 decimales
const GAME_TYPES = ['coinflip', 'dice', 'higherLower'] as const;

async function scanTiersForPair(
  redis: Redis,
  gameType: typeof GAME_TYPES[number]
): Promise<{ tier: number; pair: [string, string] } | null> {
  // Build all keys for this gameType
  const keys = TIERS_USDC.map(tier => QUEUE_KEY(tier, gameType)); // cryptoduels:mm:queue:{tier}:{suffix}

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
  return `cryptoduels:mm:queue:${tier}:chess:${bucket}:${rdBand}`; // dimension extra, no implementada
}

// Pairing: intenta mismo bucket primero, expande si timeout
async function findChessOpponent(
  redis: Redis,
  player: { address: string; rating: number; rd: number },
  tier: number
) {
  const exactKey = chessQueueKey(tier, player.rating, player.rd);
  // atomicPair real espera (queue, induel, tierId, gameType, playerPfx, duelPfx, pendingPfx, pendingTtlMs, sweepKey, nowMs)
  const exactPair = await redis.atomicPair(exactKey, INDUEL_KEY, String(tier), 'chess', PLAYER_KEY_PREFIX, DUEL_KEY_PREFIX, PENDING_KEY_PREFIX, String(PENDING_MATCH_TTL_MS), PENDING_SWEEP_KEY, String(Date.now()));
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

## 8. Testing Patterns (Vitest 5.x)

Tests del worker corren contra un Redis real (testcontainers) o `vi.fn()` factories — `ioredis-mock` esta deprecated. Lo que hay que verificar no es "el pop devolve dos", sino **el estado completo** que escribe el script:

```typescript
import { describe, it, expect, beforeAll } from 'vitest';
import { Redis } from 'ioredis';
import { GenericContainer } from 'testcontainers';
import { RedisMatchmakingQueue } from './redis-queue';

let redis: Redis;
let queue: RedisMatchmakingQueue;

beforeAll(async () => {
  const container = await new GenericContainer('redis:8.10.3').withExposedPorts(6379).start();
  redis = new Redis({ host: container.getHost(), port: container.getMappedPort(6379) });
  queue = new RedisMatchmakingQueue(redis);
});

it('pairs FIFO and writes induel + duel hash + pending proposal in one step', async () => {
  await queue.addPlayer('0xaaa', 1, 'coinflip');
  await queue.addPlayer('0xbbb', 1, 'coinflip');
  const match = await queue.tryMatch(1, 'coinflip');
  expect(match?.player1).toBe('0xaaa');
  expect(await queue.isInQueue('0xaaa')).toBe(false);
  expect(await queue.isInDuel('0xaaa')).toBe(true);
  expect(await redis.exists('cryptoduels:mm:pending:0xaaa')).toBe(1);
  expect(await redis.zcard('cryptoduels:mm:queue:1:0')).toBe(0);
});

it('leaves the single member in place when only one player is queued', async () => {
  await queue.addPlayer('0xccc', 1, 'coinflip');
  expect(await queue.tryMatch(1, 'coinflip')).toBeNull();
  expect(await redis.zcard('cryptoduels:mm:queue:1:0')).toBe(1);
});
```

El suite de concurrencia real esta en `matchmaking-multi-worker.property.wire.test.ts` / `redis-concurrency.wire.test.ts`: dos clientes Redis, N pairings en paralelo, cero jugadores duplicados.

---

## 9. Redis Memory Encoding Notes

Sorted sets pequenos usan **listpack** encoding (compresso, O(N) operations). Al cruzar el threshold, switchean a **skiplist** (O(log N)) — esperable spike de memoria.

Defaults Redis 8.x:
- `zset-max-listpack-entries 128`
- `zset-max-listpack-value 64`

Si tu queue puede crecer mas alla de 128 jugadores en pico, considera pre-tunear via `CONFIG SET` para evitar el pico de transicion (o aceptarlo si tu deployment Redis tiene head-room).

```bash
# Inspeccionar encoding actual
redis-cli OBJECT ENCODING cryptoduels:mm:queue:1:0
# -> "listpack" o "skiplist"
```

---

## 10. Bot Fallback — auto-inject (sin consentimiento)

> El flujo de oferta/aceptacion fue eliminado (SKILL.md §16, `bot.test.ts` Group 9). No implementes `queue:bot_offered` / `queue:bot_accepted`: ya no existen en el protocolo.

```typescript
// bot.ts
export function scheduleBotMatch(tierId: number, gameType: GameType | undefined, deps: BotDeps): void
export async function executeBotMatch(/* ... */): Promise<void>
```

Orden real: humano en cola → `scheduleBotMatch` (timer por queue key, idempotente) → tras `botMatchDelayMs` (env `BOT_MATCH_DELAY_MS`, default 5000) → `executeBotMatch` anade `BOT_ADDRESS` con `addPlayer` y llama `tryMatch`. Cancelaciones: `cancelBotMatch` al matchear/leave, `cancelAllBotTimers()` en shutdown. El bot tiene wallet on-chain y **no** sesion WS (SessionManager descarta sus notificaciones).

Limites de Redis (`bot-recovery-redis-keys.ts`):
- `cryptoduels:bot:last_attempt:{bot}` — `SET NX PX` cooldown (un intento por ventana).
- `cryptoduels:bot:failures:{bot}` — `atomic-failure-incr.lua` (`INCR`+`EXPIRE` en un round-trip), TTL 120s, max 3 → disabled.
- `cryptoduels:bot:disabled:{bot}` — TTL 300s; un worker reiniciado se auto-cura.

Reglas: `BOT_ADDRESS` del env (`config/env-schema.ts`), nunca cero; el bot pasa por `createDuelSaga` + `generateMatchEventKey`; play-again exige el contador del event key; tests `bot.test.ts`, `bot-compensation.test.ts`, `bot-retry-limits.test.ts`, `bot-recovery-*.test.ts`.

---

## 11. Zod 4.6.x — .compile() + .validate() para HOT PATH

`.validate()` devuelve **boolean**, no el valor parseado. En el hot path: gate barato con `validate`, luego `parse` para obtener el objeto. El 35x es la ruta de input invalido sobre schemas compilados.

```typescript
import { QueueJoinSchema } from '@cryptoduels/shared/schemas/ws-messages';

const compiled = QueueJoinSchema.compile(); // una vez por proceso

function handleQueueMessage(raw: unknown): void {
  if (!compiled.validate(raw)) {
    logger.warn({ raw }, 'Invalid queue message — rejected');
    return;
  }
  const msg = compiled.parse(raw); // validate no construye resultado
  switch (msg.type) {
    case 'queue:join': processJoinQueue(msg.payload); break;
    case 'queue:leave': leaveQueue(); break;
  }
}
```

Verificado 2026-11-17: <https://github.com/colinhacks/zod/blob/main/packages/docs/content/blog/zod-4-6.mdx>. El worker aun usa `safeParse`; no hay `compile` en produccion.

---

## 12. Sources & Further Reading

- [Redis sorted sets docs](https://redis.io/docs/latest/develop/data-types/sorted-sets/) — official reference
- [ZRANGE command (la forma BYSCORE; ZRANGEBYSCORE sigue valido)](https://redis.io/docs/latest/commands/zrange/)
- [ZMPOP command (Redis 7.0+)](https://redis.io/docs/latest/commands/zmpop/)
- [Build matchmaking with Redis (official tutorial)](https://redis.io/tutorials/matchmaking-and-game-session-state-with-redis/)
- [ioredis defineCommand docs](https://github.com/redis/ioredis#lua-scripting)
- [Glicko-2 paper (Glickman, BU)](http://www.glicko.net/glicko/glicko2.pdf) — for chess SBMM (post-MVP)
- [skillratings Rust library](https://github.com/atomflunder/skillratings) — Glicko-2 reference impl
