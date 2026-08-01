# Matchmaking — Glossario del Dominio

> Términos y definiciones extraídos del código real. Prosa en español (RAE),
> identificadores en inglés (snake_case o camelCase).

Matchmaking
  Motor que empareja pares de jugadores en colas por tier y gameType.
  Implementado como `IMatchmakingQueue` con dos Backends:
  `MatchmakingQueue` (in-memory) y `RedisMatchmakingQueue` (ioredis).
  El Composition Root selecciona el backend según `REDIS_URL`.

tierId
  Identificador numérico entero (1..6) que determina el nivel del jugador.
  Mapea a un `TierConfig` en `packages/shared/src/constants/tiers.ts`.
  NO es lo mismo que `tierUsdc` (ver abajo).

tierUsdc
  Entrada del juego en USDC (cantidad exacta). Usado como clave del mapa
  `QUEUE_TIMEOUT_S` y como sufijo en las keys de Redis.
  Valores reales: 1, 5, 10, 50, 100. Los TierConfig.id coinciden
  parcialmente: tierId 1 → 1 USDC, tierId 3 → 10 USDC (id=entryAmount para tiers 1,3,5;
  pero tierId 2 → 5 USDC, tierId 4 → 25 USDC, tierId 6 → 100 USDC).

queue bucket
  Grupo FIFO de jugadores emparejables: combina `queueKey(tierId, gameType)`.
  Forma: `cryptoduels:mm:queue:{tierId}:{gameSuffix}`.
  `gameSuffix` = `'instant'` para gameType undefined, o el número del GameType.
  Ejemplo: `cryptoduels:mm:queue:3:0` (tier 3, instant), `cryptoduels:mm:queue:3:5` (tier 3, Pong).

gameType
  Tipo de juego. `undefined` = modo instant (bucketero compartido, juego
  random al emparejar). Valores concretos: `GameType` del shared package.
  El emparejamiento solo ocurre entre jugadores del MISMO bucket
  (mismo tierId + mismo gameType).

instant game bucket
  Bucket especial donde `gameType` es `undefined`. Ambos jugadores sin
  gameType comparten la misma cola y reciben un juego aleatorio
  `pickRandomInstantGame()` en el momento del pair.

FIFO position
  Posición del jugador en la cola: índice 0-based delsorted set de Redis,
  1-based desde la perspectiva del cliente. Se almacena como timestamp
  `joinedAt` (score) en el Sorted Set → el primero en llegar tiene el
  menor score y es el primero en salir.

tryMatch
  Operación atómica que toma los dos primeros jugadores de un bucket y los
  empareja. En la cola in-memory: `queue.shift()` dos veces. En Redis:
  script Lua `atomicPair` (ZPOPMIN x2 + SADD induel + DEL PLAYER_KEY x2 +
  HSET DUEL_KEY x2).

event-driven matching
  El emparejamiento se dispara inmediatamente al añadir un jugador (`addPlayer`
  → `tryMatch` en `join-queue.ts`). No hay tick polling que recorra las colas.
  El tick (`tick.ts`) solo ejecuta expireStale + heartbeat de stats, NUNCA matching.

queue:joined
  Mensaje WS que el cliente recibe al unirse: `{ type: "queue:joined", payload: { gameType?, tier, position } }`.

queue:position_update
  Push fire-and-forget del worker al cliente con la posición actualizada:
  `{ type: "queue:position_update", payload: { position } }`. Se emite tras
  cada `tryMatch` que libera posiciones.

queue:heartbeat
  Push de heartbeat cada 5s con queueDepth: `{ type: "queue:heartbeat", payload: { queueDepth } }`.
  Emitido solo cuando hay Redis activo.

queue:leave
  Mensaje de confirmación al abandonar cola: `{ type: "queue:left", payload?: { tier, gameType? } }`.

queue:timeout
  Notificación cuando el timeout max-wait se dispara: `{ type: "queue:timeout", payload: { tier, gameType? } }`.

queue:bot_offered
  Oferta de oponente bot tras el timeout de espera: `{ type: "queue:bot_offered", payload: { tier, gameType, timeoutMs } }`.

match:pending
  Notificación intermedia tras emparejar, antes de la confirmación on-chain:
  `{ type: "match:pending", payload: { gameType, tier } }`.

match:found
  Confirmación del duelo con id en-chain: `{ type: "match:found", payload: { duelId, opponent, gameType, entryAmount } }`.

duel:cancelled
  Notificación de cancelación de duelo (compensation saga):
  `{ type: "duel:cancelled", payload: { duelId, reason } }`.

MatchmakingQueue (in-memory)
  Implementación en memoria para desarrollo local y BDD. Estructura:
  `Map<key, PlayerEntry[]>` para colas. `Map<address, key>` para lookup.
  `Map<address, DuelEntry>` para duelos activos. `Map<address, GracePeriodEntry>`
  para reconexión. `GRACE_PERIOD_MS = 15_000`.

RedisMatchmakingQueue
  Implementación con Redis para producción. Claves: `mm:queue:{tier}:{game}`,
  `mm:player:{addr}`, `mm:induel`, `mm:duel:{addr}`, `mm:grace:{addr}`.
  Scripts Lua: `atomicAddPlayer`, `atomicPair`, `atomicClearDuel`.

Grace period
  Ventana de 15 s tras desconexión donde el jugador mantiene su posición.
  Implementado con `setTimeout` (in-memory) o Redis key con TTL (Redis).
  Si reconecta en este periodo → restaura posición ORIGINAL (no al final).
  Si no → se borra automáticamente y el jugador se remueve de la cola.

clearDuel
  Liberar un jugador del estado `inDuel`. Por diseño de par: liberar a un
  jugador libera también a su opONENTE (pair invariant). Previene huérfanos
  que no pueden reingresar a la cola.

inDuel
  Estado booleano por jugador que indica si está en un duelo activo.
  Se usa como puerta en `addPlayer` → `ALREADY_IN_DUEL`.

PlayerEntry
  Registro de jugador en la cola: `{ address, tierId, gameType, joinedAt }`.
  `joinedAt` es timestamp ms para orden FIFO.

AddResult
  Resultado de `addPlayer`:
  `{ success: true, position: number }` o
  `{ success: false, errorCode, errorMessage }`.

ErrorCode (matchmaking)
  `ALREADY_IN_QUEUE` — ya en cola.
  `ALREADY_IN_DUEL` — en duelo activo.
  `QUEUE_FULL` — cola llena (máx 100 por bucket, solo Redis).
  `INVALID_TIER` — tierId no existe.
  `INSUFFICIENT_BALANCE` — saldo < entryAmount.
  `RATE_LIMITED` / `COOLDOWN_ACTIVE` — spam protection.
  `INTERNAL_ERROR` — servicio pausado.

MAX_QUEUE_SIZE
  Límite de 100 jugadores por bucket. Solo aplicado en `RedisMatchmakingQueue`
  (in-memory no tiene este límite).

QUEUE_TIMEOUT_S
  Mapa tierUsdc → timeout en segundos: `{ 1: 30, 5: 45, 10: 60, 50: 120, 100: 60 }`.
  Default: 60 s. Usado por `getQueueTimeout(tierUsdc)`.

maxQueueWaitMs
  Configuración del worker que se pasa a `startQueueTimeout`. En la práctica
  se deriva de `QUEUE_TIMEOUT_S` o de `config.maxQueueWaitMs`.

bot consent
  Flujo Property #8 (MATCHMAKING-CONSTITUTION): tras timeout, se ofrece bot
  al jugador con `queue:bot_offered`. El jugador responde con `queue:bot_accepted`
  o `queue:leave`. El consentimiento se gestiona en memoria (`pendingOffers` Map).
  Silencio = auto-rechazo.

scheduleBotMatch
  Programa la inserción de un oponente bot tras `BOT_MATCH_DELAY_MS`.
  Si `botConsentEnabled` → invoca `offerBotMatch`. Si no → `executeBotMatch`.
  Bot se añade como jugador real a la cola → `isInQueue` lo ve.

compensation (saga)
  Al fallar `createDuel` on-chain, se compensa: `clearDuel` x2, re-queue x2,
  notificar `duel:cancelled`. Se dispara `onCompensationRequeue` para reprogramar bot.

createDuelSaga
  Orquestación: notificar `match:pending` → enviar tx `createDuel` → esperar
  `DuelCreated` event. En error → COMPENSAR (clearDuel + requeue + notificar).
  Idempotencia via eventKey: `txHash:logIndex`.

Session Manager
  Capa que mantiene el mapeo `address → WebSocket`. `notifyPlayer` y
  `notifyPlayers` son las vías para enviar mensajes al cliente.

Circuit Breaker
  En `createDuel` saga: 3 fallos en 30 s → break abierto (todo matchmaking se detiene).
  Compartido por todas las fuentes (humano + bot).

cooldown
  Protección contra spam en `queue:join`: `SET NX EX 2` por player address
  en Redis. Si ya se unió en los últimos 2 s → `COOLDOWN_ACTIVE`.

MATCHMAKING-UPDATED
  Evento del event bus que emite cambios de queue depth. Consumido por lobby
  stats y por broadcast de posición a queue completa tras un match.

pause controller
  Mecanismo que permite pausar matchmaking por razón (ej. wallet emergency).
  `isPaused()` → `join-queue` devuele `INTERNAL_ERROR`. `leave-queue` siempre
  permitido.