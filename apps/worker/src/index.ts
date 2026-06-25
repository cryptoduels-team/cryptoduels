/**
 * CryptoDuels Worker — Composition Root
 *
 * Wires all dependencies and starts the server. Business logic lives in domain
 * folders, not here. Startup: config → RPC → nonce → HTTP → WS → events → ready.
 * Shutdown: draining → notify clients → drain txs → close servers → exit.
 */

import 'dotenv/config';
import { NonceManager } from './auth/nonce.js';
import { SiweVerifier } from './auth/siwe.js';
import { ChessBot } from './chess/bot.js';
import { ClockTicker } from './chess/clock-ticker.js';
import { ChessGameManager } from './chess/game-manager.js';
import { OrphanHandler } from './chess/orphan-handler.js';
import { ChessResolver } from './chess/resolver.js';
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
import { cancelAllOffers } from './matchmaking/bot-consent.js';
import { MatchmakingQueue } from './matchmaking/queue.js';
import { MatchmakingPauseController } from './matchmaking/pause-controller.js';
import { RedisMatchmakingQueue } from './matchmaking/redis-queue.js';
import { CompensationMonitor } from './monitoring/compensation-monitor.js';
import { OperatorBalanceMonitor } from './operator/balance-monitor.js';
import { createClients } from './operator/clients.js';
import { NonceQueue } from './operator/nonce-queue.js';
import { CLOSE_CODES } from './ws/close-codes.js';
import { DeliveryManager } from './ws/delivery-manager.js';
import { Heartbeat } from './ws/heartbeat.js';
import { WsServer } from './ws/server.js';
import { SessionManager } from './ws/sessions.js';
import { StatsBroadcaster } from './ws/stats-broadcaster.js';

async function main(): Promise<void> {
  logger.info('worker:starting', { chainId: config.chainId, port: config.port });

  // --- Step 1: Create RPC clients ---
  const clients = createClients(config);

  // --- Step 2: Verify RPC connectivity ---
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

  // --- Step 3: Sync operator nonce ---
  const nonceQueue = new NonceQueue(clients.publicClient, clients.operatorAccount.address);
  try {
    await nonceQueue.sync();
  } catch (err) {
    logger.error('nonce:sync_failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
  }

  // --- Step 3b: Create the matchmaking pause controller ---
  const pauseController = new MatchmakingPauseController();

  // --- Step 3c: Connect Redis (optional) ---
  const redisEnabled = config.redisUrl.length > 0;
  const redis = redisEnabled ? getRedisClient({ url: config.redisUrl }) : null;
  if (redis) {
    await redis.connect();
    logger.info('redis:ready', { url: config.redisUrl.replace(/\/\/.*@/, '//<redacted>@') });
  } else {
    logger.info('redis:disabled', { reason: 'REDIS_URL not set' });
  }

  // --- Create infrastructure ---
  const bus = new TypedEventBus();

  // Subscribe compensation monitor before any saga can run — catches escalations
  // emitted during startup (e.g., state reconciliation or early bot matches).
  const compensationMonitor = new CompensationMonitor(bus);
  compensationMonitor.start();

  // Select implementations based on Redis availability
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

  // --- Create domain instances ---
  const nonceManager = new NonceManager();
  nonceManager.start();

  const siweVerifier = new SiweVerifier(nonceManager, config);
  const sessions = new SessionManager();
  const duelState = new DuelStateManager();
  const duelCreator = new DuelCreator(
    clients.walletClient,
    clients.publicClient,
    nonceQueue,
    config,
  );

  // --- Step 3d: Create chess game infrastructure ---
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
      if (!snapshot || snapshot.status !== 'active') return;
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

  // --- Step 3e: Create chess resolver (on-chain bridge) ---
  // NOTE: chessResolver.start(bus) is deferred to AFTER eventListener.start()
  // to prevent event replay from triggering resolve() on already-settled duels,
  // which would desync the NonceQueue nonce counter.
  const chessResolver = new ChessResolver(duelCreator, duelState);

  // --- Step 3f: Pong infrastructure (composition root for the money path) ---
  const pong = createPongBootstrap({ bus, duelCreator, duelState });

  // --- Step 4: Start HTTP server (health checks) ---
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

  // --- Step 5: Create delivery manager + stats broadcaster ---
  const deliveryManager = new DeliveryManager(sessions);

  // --- Step 5b: Start WebSocket server ---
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
  });

  // Start pong tick loop now that the manager is reachable from the WS deps.
  // The loop runs even when no games exist (size=0 short-circuits each step),
  // so a single start point at boot keeps the lifecycle symmetric with chess.
  pong.loop.start();

  const heartbeat = new Heartbeat(sessions);
  heartbeat.start();
  const statsBroadcaster = new StatsBroadcaster(matchmaking, sessions, bus);
  statsBroadcaster.start();

  // --- Step 6: Start event listener ---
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

  // --- Step 6a': Start pong resolver — same defer-until-after-replay rule. ---
  // @security The pong resolver subscribes to PongGameEnded on the bus and
  // settles the duel on-chain via DuelCreator. Starting BEFORE replay would
  // cause the same nonce desync as chess.
  pong.resolver.start(bus);

  // --- Step 6b: Reconcile in-memory duel state with on-chain ---
  await reconcileDuelState(duelState, matchmaking, clients.publicClient, config);

  // --- Step 6c: Start Duel Reaper (replaces VRF timeout monitor) ---
  const duelReaper = new DuelReaper(duelState, duelCreator, matchmaking, sessions, clients.publicClient, config);
  duelReaper.start();

  // --- Step 6d: Start Operator Balance Monitor ---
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

  // --- Step 7: Set health state → ready ---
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

  // --- Periodic cleanup (every 10 minutes) ---
  const cleanupTimer = setInterval(() => duelState.cleanup(), 10 * 60 * 1000);
  cleanupTimer.unref();

  // --- Graceful shutdown ---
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

    // 2. Cancel pending bot timers and outstanding bot offers
    cancelAllBotTimers();
    cancelAllOffers();

    // 2b. Stop Duel Reaper
    duelReaper.stop();

    // 2c. Stop Balance Monitor
    balanceMonitor.stop();
    pauseController.resume('OPERATOR_BALANCE_EMERGENCY'); // clear pause on shutdown

    // 2c'. Shutdown pong infrastructure (unsubscribe → drain → stop tick → clear state)
    await shutdownPongBootstrap(pong);

    // 2c. Shutdown chess infrastructure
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
    await nonceQueue.drain(20_000);

    // 7. Stop event listener
    eventListener.stop();

    // 8. Stop nonce manager
    nonceManager.stop();

    // 9. Stop stats broadcaster + delivery manager
    statsBroadcaster.stop();
    deliveryManager.clear();

    // 9b. Stop compensation monitor
    compensationMonitor.stop();

    // 10. Disconnect event bus
    bus.removeAllListeners();

    // 11. Disconnect Redis
    if (redisEnabled) await disconnectRedis();

    // 12. Close WS server
    wsServer.close();

    // 13. Close HTTP server
    await healthServer.close();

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
    stack: err instanceof Error ? err.stack : undefined,
  });
  process.exit(1);
});
