/**
 * CryptoDuels Worker — Bootstrap / Composition Root
 *
 * Wires all dependencies and starts the server. Business logic lives in
 * domain folders (auth, chess, duels, events, etc.), not here.
 *
 * Startup: config → RPC → nonce → HTTP → WS → events → ready.
 * Shutdown: draining → notify clients → drain txs → close servers → exit.
 */

import 'dotenv/config';
import { TIERS } from '@cryptoduels/shared/src/constants/tiers.js';
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { INSTANT_GAME_TYPES, SKILL_GAME_TYPES } from '@cryptoduels/shared/src/types/duel.js';
import type { Redis } from 'ioredis';
import { NonceManager } from './auth/nonce.js';
import { SiweVerifier } from './auth/siwe.js';
import { AntiCheatStore, setAntiCheatStore } from './chess/anti-cheat-multigame.js';
import { ChessBot } from './chess/bot.js';
import { ClockTicker } from './chess/clock-ticker.js';
import { ChessGameManager } from './chess/game-manager.js';
import { OrphanHandler } from './chess/orphan-handler.js';
import { ChessResolver } from './chess/resolver.js';
import { FencingToken } from './concurrency/fencing-token.js';
import { config } from './config.js';
import { DuelCreator } from './duels/creator.js';
import { DuelReaper } from './duels/duel-reaper.js';
import { reconcileDuelState } from './duels/reconcile.js';
import { DuelStateManager } from './duels/state.js';
import { EventListener } from './events/listener.js';
import { EventProcessor } from './events/processor.js';
import { createPongBootstrap, shutdownPongBootstrap } from './games/pong/bootstrap.js';
import { HealthServer } from './health/server.js';
import { RedisCheckpointStore } from './infra/checkpoint-store.js';
import { TypedEventBus } from './infra/event-bus.js';
import type { ICheckpointStore, IMatchmakingQueue } from './infra/interfaces.js';
import { InMemoryCheckpointStore } from './infra/interfaces.js';
import { PlayerMutex } from './infra/player-mutex.js';
import { disconnectRedis, getRedisClient, redisHealthCheck } from './infra/redis.js';
import { logger } from './logger.js';
import { cancelAllBotTimers } from './matchmaking/bot.js';
import { MatchmakingPauseController } from './matchmaking/pause-controller.js';
import { MatchmakingQueue } from './matchmaking/queue.js';
import { reconcileQueues } from './matchmaking/queue-reconcile.js';
import { expireStaleQueueEntries } from './matchmaking/queue-timeout.js';
import { RedisMatchmakingQueue } from './matchmaking/redis-queue.js';
import { createMatchmakingTick, type TickQueue, type TickRedis } from './matchmaking/tick.js';
import { CompensationMonitor } from './monitoring/compensation-monitor.js';
import { OperatorBalanceMonitor } from './operator/balance-monitor.js';
import { createClients } from './operator/clients.js';
import { NonceQueue } from './operator/nonce-queue.js';
import { CLOSE_CODES } from './ws/close-codes.js';
import { DeliveryManager } from './ws/delivery-manager.js';
import { Heartbeat } from './ws/heartbeat.js';
import { startDlqMonitor } from './ws/saga/dlq.js';
import { WsServer } from './ws/server.js';
import { SessionManager } from './ws/sessions.js';
import { StatsBroadcaster } from './ws/stats-broadcaster.js';

/** Bootstrap the worker: wire dependencies and start all subsystems. */
export async function main(): Promise<void> {
  logger.info('worker:starting', { chainId: config.chainId, port: config.port });

  // ── RPC ───────────────────────────────────────────────────────────
  const clients = createClients(config);
  let blockNumber: bigint;
  try {
    blockNumber = await clients.publicClient.getBlockNumber();
    logger.info('rpc:connected', { blockNumber: blockNumber.toString() });
  } catch (err) {
    logger.error('rpc:connection_failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
  }

  // ── Nonce queue ───────────────────────────────────────────────────
  const nonceQueue = new NonceQueue(clients.publicClient, clients.operatorAccount.address);
  try {
    await nonceQueue.sync();
  } catch (err) {
    logger.error('nonce:sync_failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
  }

  // ── Redis ─────────────────────────────────────────────────────────
  const redisEnabled = config.redisUrl.length > 0;
  let redis: Redis | null = redisEnabled ? getRedisClient({ url: config.redisUrl }) : null;
  if (redis) {
    try {
      await redis.connect();
      logger.info('redis:ready', { url: config.redisUrl.replace(/\/\/.*@/, '//<redacted>@') });
    } catch (err) {
      // Fail closed to the in-memory backend: a Redis client that cannot
      // establish a TCP handshake silently drops every command — nonce
      // anti-replay and queues would break without any signal. Never treat
      // "lazyConnect resolved" as "Redis operational".
      logger.error('redis:connect_failed_fallback_inmemory', {
        error: err instanceof Error ? err.message : String(err),
      });
      redis = null;
    }
  } else {
    logger.info('redis:disabled', { reason: 'REDIS_URL not set' });
  }

  // ── Infra (matchmaking, mutex, checkpoint, bus) ───────────────────
  const fencingToken = redis ? new FencingToken(redis) : undefined;
  const bus = new TypedEventBus();
  const compensationMonitor = new CompensationMonitor(bus);
  compensationMonitor.start();

  let dlqMonitorCleanup: (() => void) | undefined;
  if (redis) dlqMonitorCleanup = startDlqMonitor(redis);

  const checkpointStore: ICheckpointStore = redis
    ? new RedisCheckpointStore(redis)
    : new InMemoryCheckpointStore();

  const matchmaking: IMatchmakingQueue = redis
    ? new RedisMatchmakingQueue(redis)
    : new MatchmakingQueue();

  const playerMutex = redis ? new PlayerMutex(redis) : null;

  logger.info('worker:infra', {
    redis: redisEnabled,
    matchmaking: redis ? 'redis' : 'in-memory',
    checkpoint: redis ? 'redis' : 'in-memory',
    mutex: redis ? 'redis' : 'none',
  });

  // ── Core services ─────────────────────────────────────────────────
  // D2: fail-closed — NonceManager requires Redis
  if (!redis) {
    throw new Error('NonceManager requires Redis — service unavailable');
  }
  const nonceManager = new NonceManager(redis);
  const siweVerifier = new SiweVerifier(nonceManager, config);
  const sessions = new SessionManager();
  const duelState = new DuelStateManager();
  const duelCreator = new DuelCreator(
    clients.walletClient,
    clients.publicClient,
    nonceQueue,
    config,
  );

  // ── Chess subsystem ───────────────────────────────────────────────
  // D1: Anti-cheat store backed by Redis
  const antiCheatStore = redis ? new AntiCheatStore(redis) : undefined;
  if (antiCheatStore) setAntiCheatStore(antiCheatStore);

  const chessManager = new ChessGameManager(
    {
      chessTimeLimitMs: config.chessTimeLimitMs,
      chessMaxConcurrentGames: config.chessMaxConcurrentGames,
    },
    async (result) => {
      const duelIdStr = result.duelId.toString();
      bus.emit('ChessGameEnded', {
        duelId: result.duelId,
        winner: result.winner,
        reason: result.reason,
        replayLog: result.replayLog,
      });
      logger.info('chess:game_end_callback', {
        action: 'chess_game_end_callback',
        duelId: duelIdStr,
        winner: result.winner,
        reason: result.reason,
      });
    },
  );

  const chessBot = new ChessBot(
    chessManager,
    {
      chessBotDelayMinMs: config.chessBotDelayMinMs,
      chessBotDelayMaxMs: config.chessBotDelayMaxMs,
    },
    (duelId, move) => {
      // Bot moves bypass the WS command handler — broadcast chess:move_made.
      // Same status guard as chess-move.ts: if the bot's own clock expired
      // during applyMove, endGameWin sets status to 'resolving' and returns
      // state without applying the move — broadcasting would send a never-
      // applied move to the players (closes deepsec adversarial finding).
      const snapshot = chessManager.getGameSnapshot(duelId);
      if (snapshot?.status !== 'active') return;
      sessions.notifyPlayers([snapshot.whiteAddress, snapshot.blackAddress], {
        type: 'chess:move_made',
        payload: {
          duelId: duelId.toString(),
          move,
          fen: snapshot.fen,
          whiteTimeMs: snapshot.whiteTimeMs,
          blackTimeMs: snapshot.blackTimeMs,
        },
      });
    },
  );

  const clockTicker = new ClockTicker(chessManager);
  clockTicker.start();
  const orphanHandler = new OrphanHandler(chessManager, config.chessDisconnectGraceMs);

  // ── Pong subsystem ────────────────────────────────────────────────
  const pong = createPongBootstrap({ bus, duelCreator, duelState });

  // ── Health server ─────────────────────────────────────────────────
  // Declared BEFORE HealthServer: the health endpoints call these getters and
  // healthServer.listen() awaits, releasing the event loop — a probe arriving
  // before initialization would hit a TDZ ReferenceError.
  const pauseController = new MatchmakingPauseController();
  const healthServer = new HealthServer({
    publicClient: clients.publicClient,
    getOnlineCount: () => sessions.onlineCount,
    getQueueDepth: () => matchmaking.getTotalWaiting(),
    getActiveDuels: () => duelState.getActiveDuels().length,
    checkRedis: redisEnabled ? redisHealthCheck : undefined,
    isMatchmakingPaused: () => pauseController.isPaused(),
    getPauseReason: () => pauseController.getReason(),
  });
  await healthServer.listen(config.port);

  // ── Event processing ──────────────────────────────────────────────
  const deliveryManager = new DeliveryManager(sessions);
  const eventProcessor = new EventProcessor(
    duelState,
    sessions,
    matchmaking,
    bus,
    clients.publicClient,
    config.vaultAddress,
    deliveryManager,
    chessManager,
    pong.manager,
    pong.endedGames,
  );
  const eventListener = new EventListener(
    clients.publicClient,
    clients.wsPublicClient,
    config,
    (logs) => eventProcessor.processLogs(logs),
    checkpointStore,
  );
  await eventListener.start();

  // ── Reconciliation ────────────────────────────────────────────────

  // Resolvers start AFTER event replay to prevent nonce desync.
  const chessResolver = new ChessResolver(duelCreator, duelState);
  chessResolver.start(bus);

  // @security The pong resolver subscribes to PongGameEnded on the bus and
  // settles the duel on-chain via DuelCreator. Starting BEFORE replay would
  // cause the same nonce desync as chess.
  pong.resolver.start(bus);

  await reconcileDuelState(duelState, matchmaking, clients.publicClient, config);

  if (redis) {
    await reconcileQueues(
      matchmaking,
      redis,
      clients.publicClient,
      config.vaultAddress as `0x${string}`,
    );
  }

  // ── WS server ─────────────────────────────────────────────────────
  const reauthIntervalMs = 30 * 60 * 1000;
  const onAuthenticated: NonNullable<import('./ws/server.js').WsServerDeps['onAuthenticated']> = (
    ws,
  ) => {
    const reauthTimer = setInterval(async () => {
      if (!ws.authenticated) return;
      try {
        const address = ws.address;
        const session = address === undefined ? undefined : sessions.get(address);
        if (!session) {
          ws.close(4001, 'Session expired');
          return;
        }
        ws.lastAuthValidation = Date.now();
        const maxAge = reauthIntervalMs * 2;
        const now = Date.now();
        if (ws.lastAuthValidation > 0 && now - ws.lastAuthValidation > maxAge) {
          ws.close(4001, 'Session expired');
          return;
        }
      } catch (err) {
        logger.error('ws:reauth_error', {
          playerId: ws.address,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }, reauthIntervalMs);
    ws.reauthTimer = reauthTimer;
  };

  const wsServer = new WsServer(healthServer.httpServer, {
    config,
    sessions,
    siweVerifier,
    matchmaking,
    duelCreator,
    duelState,
    nonceManager,
    publicClient: clients.publicClient,
    bus,
    deliveryManager,
    playerMutex,
    chessManager,
    chessBot,
    pongManager: pong.manager,
    pauseController,
    fencingToken,
    onAuthenticated,
  });

  // ── Start background services ─────────────────────────────────────
  pong.loop.start();

  const heartbeat = new Heartbeat(sessions);
  heartbeat.start();
  const statsBroadcaster = new StatsBroadcaster(matchmaking, sessions, bus);
  statsBroadcaster.start();

  // Matchmaking tick (heartbeat + position push) — Redis mode only.
  let matchmakingTick: { start(): void; stop(): void } | null = null;
  if (redis) {
    const allGames: number[] = [...INSTANT_GAME_TYPES, ...SKILL_GAME_TYPES];
    const tickQueues: TickQueue[] = TIERS.flatMap((tier) =>
      allGames.map((gameType) => ({
        gameType,
        tierUsdc: tier.id,
        expireStale: (gt: number, ti: number) => expireStaleQueueEntries(redis, gt as GameType, ti),
        tryMatch: (gt: number, ti: number) => matchmaking.tryMatch(ti, gt as GameType),
        updateStats: async (_gt: number, _ti: number) => {},
      })),
    );
    matchmakingTick = createMatchmakingTick({
      queues: tickQueues,
      redis: redis as unknown as TickRedis,
      sessions,
    });
    matchmakingTick.start();
  }

  // ── Reaper & monitoring ───────────────────────────────────────────
  const duelReaper = new DuelReaper(
    duelState,
    duelCreator,
    matchmaking,
    sessions,
    clients.publicClient,
    config,
  );
  duelReaper.start();

  const balanceMonitor = new OperatorBalanceMonitor(
    clients.publicClient,
    clients.operatorAccount.address,
    (newTier, prevTier) => {
      if (newTier === 'EMERGENCY') pauseController.pause('OPERATOR_BALANCE_EMERGENCY');
      else if (prevTier === 'EMERGENCY') pauseController.resume('OPERATOR_BALANCE_EMERGENCY');
    },
  );
  balanceMonitor.start();

  // ── Ready ─────────────────────────────────────────────────────────
  healthServer.setState('ready');

  if (config.botEnabled && config.botAddress) {
    logger.info('bot:enabled', {
      botAddress: config.botAddress,
      matchDelayMs: config.botMatchDelayMs,
    });
  }

  logger.info('worker:ready', {
    port: config.port,
    chainId: config.chainId,
    operator: clients.operatorAccount.address,
    vault: config.vaultAddress,
    botEnabled: config.botEnabled,
  });

  const cleanupTimer = setInterval(() => duelState.cleanup(), 10 * 60 * 1000);
  cleanupTimer.unref();

  // ── Shutdown ──────────────────────────────────────────────────────
  let isShuttingDown = false;

  async function shutdown(signal: string): Promise<void> {
    if (isShuttingDown) return;
    isShuttingDown = true;

    logger.info('worker:shutdown_start', { signal });

    const watchdog = setTimeout(
      () => {
        logger.error('worker:shutdown_watchdog', { signal });
        process.exit(1);
      },
      (config.drainingSeconds - 2) * 1000,
    );
    watchdog.unref();

    healthServer.setState('draining');
    cancelAllBotTimers();
    duelReaper.stop();
    matchmakingTick?.stop();
    balanceMonitor.stop();
    pauseController.resume('OPERATOR_BALANCE_EMERGENCY');
    await shutdownPongBootstrap(pong);
    chessResolver.stop();
    clockTicker.stop();
    chessBot.shutdown();
    orphanHandler.shutdown();
    chessManager.shutdown();

    sessions.closeAll(CLOSE_CODES.SERVER_SHUTDOWN, 'Server shutting down');
    heartbeat.stop();
    clearInterval(cleanupTimer);
    await nonceQueue.drain(20_000);
    eventListener.stop();
    statsBroadcaster.stop();
    deliveryManager.clear();
    compensationMonitor.stop();
    dlqMonitorCleanup?.();
    bus.removeAllListeners();
    if (redisEnabled) await disconnectRedis();
    wsServer.close();
    await healthServer.close();
    healthServer.httpServer.closeIdleConnections();

    logger.info('worker:shutdown_complete', { signal });
    process.exit(0);
  }

  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));
}
