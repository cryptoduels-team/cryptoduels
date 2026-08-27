/**
 * CryptoDuels Worker — Composition Root
 *
 * Wires all dependencies and starts the server. Business logic lives in domain
 * folders, not here. Startup: config → RPC → nonce → HTTP → WS → events → ready.
 * Shutdown: draining → notify clients → drain txs → close servers → exit.
 */

import 'dotenv/config';
import type { Redis } from 'ioredis';
import { TIERS } from '@cryptoduels/shared/src/constants/tiers.js';
import {
  type GameType,
  INSTANT_GAME_TYPES,
  SKILL_GAME_TYPES,
} from '@cryptoduels/shared/src/types/duel.js';
import { NonceManager } from './auth/nonce.js';
import { SiweVerifier } from './auth/siwe.js';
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
import {
  type ICheckpointStore,
  type IMatchmakingQueue,
  InMemoryCheckpointStore,
} from './infra/interfaces.js';
import { PlayerMutex } from './infra/player-mutex.js';
import { disconnectRedis, getRedisClient, redisHealthCheck } from './infra/redis.js';
import { logger } from './logger.js';
import { cancelAllBotTimers } from './matchmaking/bot.js';
import { MatchmakingPauseController } from './matchmaking/pause-controller.js';
import { MatchmakingQueue } from './matchmaking/queue.js';
import { expireStaleQueueEntries } from './matchmaking/queue-timeout.js';
import { RedisMatchmakingQueue } from './matchmaking/redis-queue.js';
import { createMatchmakingTick, type TickQueue, type TickRedis } from './matchmaking/tick.js';
import { reconcileQueues } from './matchmaking/queue-reconcile.js';
import { CompensationMonitor } from './monitoring/compensation-monitor.js';
import { startDlqMonitor } from './ws/saga/dlq.js';
import { OperatorBalanceMonitor } from './operator/balance-monitor.js';
import { createClients } from './operator/clients.js';
import { NonceQueue } from './operator/nonce-queue.js';
import { clearTxLimit } from './operator/tx-limiter.js';
import { CLOSE_CODES } from './ws/close-codes.js';
import { DeliveryManager } from './ws/delivery-manager.js';
import { Heartbeat } from './ws/heartbeat.js';
import { WsServer } from './ws/server.js';
import { SessionManager } from './ws/sessions.js';
import { StatsBroadcaster } from './ws/stats-broadcaster.js';

async function main(): Promise<void> {
  logger.info('worker:starting', { chainId: config.chainId, port: config.port });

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

  const nonceQueue = new NonceQueue(clients.publicClient, clients.operatorAccount.address);
  try {
    await nonceQueue.sync();
  } catch (err) {
    logger.error('nonce:sync_failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
  }

  const pauseController = new MatchmakingPauseController();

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

  const fencingToken = redis ? new FencingToken(redis) : undefined;

  const bus = new TypedEventBus();
  const compensationMonitor = new CompensationMonitor(bus);
  compensationMonitor.start();

  // R4: Start DLQ monitor for saga dead-letter queue depth alerts
  let dlqMonitorCleanup: (() => void) | undefined;
  if (redis) {
    dlqMonitorCleanup = startDlqMonitor(redis);
  }

  const checkpointStore: ICheckpointStore = redis
    ? new RedisCheckpointStore(redis)
    : new InMemoryCheckpointStore();

  const matchmaking: IMatchmakingQueue = redis
    ? new RedisMatchmakingQueue(redis)
    : new MatchmakingQueue();

  let matchmakingTick: { start(): void; stop(): void } | null = null;

  const playerMutex = redis ? new PlayerMutex(redis) : null;

  logger.info('worker:infra', {
    redis: redisEnabled,
    matchmaking: redis ? 'redis' : 'in-memory',
    checkpoint: redis ? 'redis' : 'in-memory',
    mutex: redis ? 'redis' : 'none',
  });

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

  const chessManager = new ChessGameManager(
    {
      chessTimeLimitMs: config.chessTimeLimitMs,
      chessMaxConcurrentGames: config.chessMaxConcurrentGames,
    },
    async (result) => {
      // onGameEnd callback — emit domain event for on-chain resolution
      const duelIdStr = result.duelId.toString();

      // Notify via event bus so ChessResolver handles on-chain settlement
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

  // Start resolvers AFTER event replay to prevent nonce desync on already-settled duels.

  const chessResolver = new ChessResolver(duelCreator, duelState);

  const pong = createPongBootstrap({ bus, duelCreator, duelState });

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

  const deliveryManager = new DeliveryManager(sessions);

  // WS-11: Periodic SIWE re-validation every 30 min from connection time.
  // On timeout, the session lookup either succeeds (revalidate) or fails (close the socket).
  const reauthIntervalMs = 30 * 60 * 1000;
  const onAuthenticated: NonNullable<import('./ws/server.js').WsServerDeps['onAuthenticated']> = (
    ws,
  ) => {
    const reauthTimer = setInterval(async () => {
      if (!ws.authenticated) return;
      try {
        const session = sessions.get(ws.address!);
        if (!session) {
          ws.close(4001, 'Session expired');
          return;
        }
        // Refresh the auth validation timestamp on every successful check so the
        // 2× maxAge boundary only fires when the client truly hasn't re-auth'd.
        ws.lastAuthValidation = Date.now();
        // Defense-in-depth: reject sessions whose last auth validation is stale
        // (≥2× the reauth interval). Catches revocations that failed to propagate.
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

  pong.loop.start();

  const heartbeat = new Heartbeat(sessions);
  heartbeat.start();
  const statsBroadcaster = new StatsBroadcaster(matchmaking, sessions, bus);
  statsBroadcaster.start();

  // Wire the matchmaking tick (heartbeat + position push): only for Redis mode.
  if (redis) {
    const allGames: number[] = [...INSTANT_GAME_TYPES, ...SKILL_GAME_TYPES];
    const tickQueues: TickQueue[] = TIERS.flatMap((tier) =>
      allGames.map((gameType) => ({
        gameType,
        tierUsdc: tier.id,
        expireStale: () => expireStaleQueueEntries(redis, gameType as GameType, tier.id),
        tryMatch: () => matchmaking.tryMatch(tier.id, gameType as GameType),
        updateStats: async () => {},
      })),
    );
    matchmakingTick = createMatchmakingTick({
      queues: tickQueues,
      redis: redis as unknown as TickRedis,
      sessions,
    });
    matchmakingTick.start();
  }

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

  // --- Step 6a: Start chess resolver AFTER replay completes ---
  // Event replay during startup processes historical DuelCreated events which
  // create chess games that immediately end (bot games). If the resolver is
  // listening, it enqueues resolve txs for already-settled duels, incrementing
  // the NonceQueue nonce without successful broadcasts → nonce desync.
  chessResolver.start(bus);

  // @security The pong resolver subscribes to PongGameEnded on the bus and
  // settles the duel on-chain via DuelCreator. Starting BEFORE replay would
  // cause the same nonce desync as chess.
  pong.resolver.start(bus);

  await reconcileDuelState(duelState, matchmaking, clients.publicClient, config);

  // Reconcile Redis matchmaking queue with on-chain inDuel state (PR7).
  // Only for Redis backend — in-memory queues are ephemeral.
  if (redis) {
    await reconcileQueues(matchmaking, redis, clients.publicClient, config.vaultAddress as `0x${string}`);
  }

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
      if (newTier === 'EMERGENCY') {
        pauseController.pause('OPERATOR_BALANCE_EMERGENCY');
      } else if (prevTier === 'EMERGENCY') {
        pauseController.resume('OPERATOR_BALANCE_EMERGENCY');
      }
    },
  );
  balanceMonitor.start();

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

  let isShuttingDown = false;

  async function shutdown(signal: string): Promise<void> {
    if (isShuttingDown) return;
    isShuttingDown = true;

    logger.info('worker:shutdown_start', { signal });

    // Hard watchdog — force exit if shutdown takes too long
    const watchdog = setTimeout(
      () => {
        logger.error('worker:shutdown_watchdog', { signal });
        process.exit(1);
      },
      (config.drainingSeconds - 2) * 1000,
    );
    watchdog.unref();

    // 1. Set draining state
    healthServer.setState('draining');

    // 2. Cancel pending bot timers
    cancelAllBotTimers();

    // 2b. Stop Duel Reaper
    duelReaper.stop();

    // 2b'. Stop matchmaking heartbeat/position tick
    matchmakingTick?.stop();

    // 2c. Stop Balance Monitor
    balanceMonitor.stop();
    pauseController.resume('OPERATOR_BALANCE_EMERGENCY'); // clear pause on shutdown

    // 2c'. Shutdown pong infrastructure (unsubscribe → drain → stop tick → clear state)
    await shutdownPongBootstrap(pong);

    // 2d. Shutdown chess infrastructure
    chessResolver.stop();
    clockTicker.stop();
    chessBot.shutdown();
    orphanHandler.shutdown();
    chessManager.shutdown();

    // 3. Stop accepting new WS connections + notify clients
    sessions.closeAll(CLOSE_CODES.SERVER_SHUTDOWN, 'Server shutting down');

    // 4. Stop heartbeat
    heartbeat.stop();

    // 5. Clear cleanup timer
    clearInterval(cleanupTimer);

    // 6. Drain nonce queue (wait for pending operator txs)
    clearTxLimit();
    await nonceQueue.drain(20_000);

    // 7. Stop event listener
    eventListener.stop();

    // 9. Stop stats broadcaster + delivery manager
    statsBroadcaster.stop();
    deliveryManager.clear();

    // 9b. Stop compensation monitor
    compensationMonitor.stop();

    // 9c. Stop DLQ monitor
    dlqMonitorCleanup?.();

    // 10. Disconnect event bus
    bus.removeAllListeners();

    // 11. Disconnect Redis
    if (redisEnabled) await disconnectRedis();

    // 12. Close WS server
    wsServer.close();

    // 13. Close HTTP server + kill idle keep-alive sockets (Node 18.2+)
    await healthServer.close();
    healthServer.httpServer.closeIdleConnections();

    logger.info('worker:shutdown_complete', { signal });
    process.exit(0);
  }

  // Register signal handlers — process.once() to ignore duplicate signals
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((err) => {
  logger.error('worker:fatal', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
