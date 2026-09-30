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
import { TIERS } from '@cryptoduels/shared/constants/tiers';
import type { GameType } from '@cryptoduels/shared/types/duel';
import { INSTANT_GAME_TYPES, SKILL_GAME_TYPES } from '@cryptoduels/shared/types/duel';
import type { Redis } from 'ioredis';
import { NonceManager } from './auth/nonce.js';
import { SiweVerifier } from './auth/siwe.js';
import { bootstrapChess } from './chess/bootstrap-chess.js';
import type { DrawSeedService } from './chess/resolver.js';
import { ChessResolver } from './chess/resolver.js';
import { FencingToken } from './concurrency/fencing-token.js';
import { config } from './config.js';
import { DuelCreator } from './duels/creator.js';
import { DrawSeedServiceImpl } from './duels/draw-seed-service.js';
import { DuelReaper } from './duels/duel-reaper.js';
import { reconcileDuelState } from './duels/reconcile.js';
import { DuelStateManager } from './duels/state.js';
import { EventListener } from './events/listener.js';
import { EventProcessor } from './events/processor.js';
import { createPongBootstrap, shutdownPongBootstrap } from './games/pong/bootstrap.js';
import { bootstrapHealthServer } from './health/bootstrap-health.js';
import { stopAllBulkheads } from './infra/bulkhead.js';
import { RedisCheckpointStore } from './infra/checkpoint-store.js';
import { TypedEventBus } from './infra/event-bus.js';
import type { ICheckpointStore, IMatchmakingQueue } from './infra/interfaces.js';
import { InMemoryCheckpointStore } from './infra/interfaces.js';
import { PlayerMutex } from './infra/player-mutex.js';
import { disconnectRedis, getRedisClient } from './infra/redis.js';
import { logger } from './logger.js';
import { cancelAllBotTimers } from './matchmaking/bot.js';
import { MatchmakingQueue } from './matchmaking/queue.js';
import { reconcileQueues } from './matchmaking/queue-reconcile.js';
import { expireStaleQueueEntries } from './matchmaking/queue-timeout.js';
import { RedisMatchmakingQueue } from './matchmaking/redis-queue.js';
import { createMatchmakingTick, type TickQueue, type TickRedis } from './matchmaking/tick.js';
import { CompensationMonitor } from './monitoring/compensation-monitor.js';
import { OperatorBalanceMonitor } from './operator/balance-monitor.js';
import { createClients } from './operator/clients.js';
import { NonceQueue } from './operator/nonce-queue.js';
import { VolumeCap } from './operator/volume-cap.js';
import { CLOSE_CODES } from './ws/close-codes.js';
import { DeliveryManager } from './ws/delivery-manager.js';
import { Heartbeat } from './ws/heartbeat.js';
import { createResumeTokenStore } from './ws/resume-tokens.js';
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
  // Wired after Redis (for volume cap) but before it is connected.
  // The walletClient is needed for stuck-tx recovery on restart.
  const nonceQueue = new NonceQueue(
    clients.publicClient,
    clients.operatorAccount.address,
    undefined,
    clients.walletClient,
  );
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

  // Arm the hourly operator spend cap now that Redis exists: the NonceQueue is built
  // before the Redis client, so the cap cannot be injected at construction time.
  if (redis) {
    const volumeCap = new VolumeCap(redis);
    nonceQueue.setVolumeCap(volumeCap);
    logger.info('nonce:volume_cap_armed', { maxPerHour: volumeCap.getConfig().maxPerHour });
  }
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

  // ── WS resume tokens ──────────────────────────────────────────────
  const resumeTokenStore = redis ? createResumeTokenStore(redis) : undefined;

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

  // ── Draw-seed service (shared by chess + pong) ───────────────────
  const drawSeedService: DrawSeedService = new DrawSeedServiceImpl({
    duelCreator,
    duelState,
    publicClient: clients.publicClient,
    cfg: config,
  });

  // ── Chess subsystem ───────────────────────────────────────────────
  const { chessManager, chessBot, clockTicker, orphanHandler } = bootstrapChess({
    config,
    bus,
    sessions,
    redis,
  });

  // ── Pong subsystem ────────────────────────────────────────────────
  const pong = createPongBootstrap({ bus, duelCreator, duelState, drawSeedService });

  // ── Health server ─────────────────────────────────────────────────
  const { healthServer, pauseController } = bootstrapHealthServer({
    config,
    publicClient: clients.publicClient,
    sessions,
    matchmaking,
    duelState,
    redisEnabled,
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

  // Reconstruct in-memory state from on-chain events before resolvers start.
  await reconcileDuelState(duelState, matchmaking, clients.publicClient, config);

  if (redis) {
    await reconcileQueues(
      matchmaking,
      redis,
      clients.publicClient,
      config.vaultAddress as `0x${string}`,
    );
  }

  // Resume any pending draw-seed resolutions that survived a restart.
  // This must happen after reconcileDuelState so the duel state is accurate.
  if (redis) {
    const pendingSeeds = await duelState.scanRedisPendingDrawSeeds();
    for (const { duelId } of pendingSeeds) {
      await drawSeedService.resumePendingDraw(duelId);
    }
  }

  // Resolvers start AFTER event replay and recovery to prevent nonce desync.
  const chessResolver = new ChessResolver(duelCreator, duelState, drawSeedService);
  chessResolver.start(bus);

  // @security The pong resolver subscribes to PongGameEnded on the bus and
  // settles the duel on-chain via DuelCreator. Starting BEFORE replay would
  // cause the same nonce desync as chess.
  pong.resolver.start(bus);

  // ── WS server ─────────────────────────────────────────────────────
  // Auth re-validation: every 30 min, check session is alive and < 60 min old.
  const reauthIntervalMs = 30 * 60 * 1000;
  const onAuthenticated = (ws: import('./ws/types.js').AuthenticatedWebSocket) => {
    const reauthTimer = setInterval(async () => {
      if (!ws.authenticated) return;
      try {
        const session = ws.address ? sessions.get(ws.address) : undefined;
        if (!session) {
          ws.close(4001, 'Session expired');
          return;
        }
        ws.lastAuthValidation = Date.now();
        if (
          ws.lastAuthValidation > 0 &&
          Date.now() - ws.lastAuthValidation > reauthIntervalMs * 2
        ) {
          ws.close(4001, 'Session expired');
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
    resumeTokenStore,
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

  /** Hard-exit watchdog: force-exit if graceful shutdown hangs past drainingSeconds - 2s. */
  const SHUTDOWN_HARD_TIMEOUT_MS = (config.drainingSeconds - 2) * 1000;

  async function shutdown(signal: string): Promise<void> {
    if (isShuttingDown) return;
    isShuttingDown = true;

    logger.info('worker:shutdown_start', { signal });

    // Arm the hard-exit watchdog: if the graceful drain does not complete
    // within drainingSeconds - 2s, force-kill the process.
    const watchdog = setTimeout(() => {
      logger.error('worker:shutdown_watchdog', {
        signal,
        msElapsed: SHUTDOWN_HARD_TIMEOUT_MS,
        hint: 'Graceful shutdown did not complete; forcing exit',
      });
      process.exit(1);
    }, SHUTDOWN_HARD_TIMEOUT_MS);
    watchdog.unref();

    try {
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

      // Drain bulkheads before closing WS connections so in-flight RPC
      // calls are rejected (not hung during WS teardown).
      await stopAllBulkheads(10_000);

      if (redisEnabled) await disconnectRedis();
      wsServer.close();
      await healthServer.close();
      healthServer.httpServer.closeIdleConnections();

      logger.info('worker:shutdown_complete', { signal });
      process.exit(0);
    } finally {
      // Always clear the watchdog — either shutdown succeeded or it was
      // interrupted. Prevents the timer from firing after the fact.
      clearTimeout(watchdog);
    }
  }

  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));
}
