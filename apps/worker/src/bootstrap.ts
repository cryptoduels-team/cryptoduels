import { createWorkerRuntime } from './infra/bootstrap-runtime.js';
import { shutdownTelemetry } from './infra/otel.js';
import { connectRedis } from './infra/redis-bootstrap.js';
import {
  configureSlowlog,
  createSlowlogReporter,
  resolveSlowlogConfig,
} from './infra/redis-slowlog.js';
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
import { publicActions } from 'viem';
import { NonceManager } from './auth/nonce.js';
import { SiweVerifier } from './auth/siwe.js';
import { startBackgroundServices } from './bootstrap-background.js';
import { bootstrapChess } from './chess/bootstrap-chess.js';
import type { DrawSeedService } from './chess/resolver.js';
import { ChessResolver } from './chess/resolver.js';
import { startRpcGuards } from './config/rpc-guards.js';
import { verifyAndWatchVaultTimeoutAlignment } from './config/vault-timeout-alignment.js';
import { startVrfOracleIfConfigured } from './config/vrf-oracle.js';
import { config } from './config.js';
import { systemClock } from './duels/adapters/system-clock.js';
import { ViemRandomnessAdapter } from './duels/adapters/viem-randomness-adapter.js';
import { ViemVaultAdapter } from './duels/adapters/viem-vault-adapter.js';
import { DuelCreator } from './duels/creator.js';
import { DrawSeedServiceImpl } from './duels/draw-seed-service.js';
import type { ReaperWriter } from './duels/duel-reaper-attempts.js';
import { reconcileDuelState } from './duels/reconcile.js';
import { DuelStateManager } from './duels/state.js';
import { EventListener } from './events/listener.js';
import { EventProcessor } from './events/processor.js';
import { createPongBootstrap, shutdownPongBootstrap } from './games/pong/bootstrap.js';
import { bootstrapHealthServer } from './health/bootstrap-health.js';
import { stopAllBulkheads } from './infra/bulkhead.js';
import { disconnectRedis } from './infra/redis.js';
import { logger } from './logger.js';
import { cancelAllBotTimers } from './matchmaking/bot.js';
import { reconcileQueues } from './matchmaking/queue-reconcile.js';
import { createClients } from './operator/clients.js';
import { NonceQueue } from './operator/nonce-queue.js';
import { createShutdownHandler } from './shutdown.js';
import { CLOSE_CODES } from './ws/close-codes.js';
import { DeliveryManager } from './ws/delivery-manager.js';
import { Heartbeat } from './ws/heartbeat.js';
import { createReauthHandler } from './ws/reauth.js';
import { createResumeTokenStore } from './ws/resume-tokens.js';
import { WsServer } from './ws/server.js';
import { SessionManager } from './ws/sessions.js';
import { StatsBroadcaster } from './ws/stats-broadcaster.js';

/** Bootstrap the worker: wire dependencies and start all subsystems. */
export async function main(): Promise<void> {
  logger.info('worker:starting', { chainId: config.chainId, port: config.port });

  // ── RPC ───────────────────────────────────────────────────────────
  const clients = createClients(config);
  let stopRpcGuards: (() => void) | undefined;
  let stopVaultTimeoutWatch: (() => void) | undefined;
  try {
    const guards = await startRpcGuards({
      config: {
        chainId: config.chainId,
        vaultAddress: config.vaultAddress,
        testnetVrfAddress: config.testnetVrfAddress,
        vrfAddress: config.vrfAddress,
      },
      clients: { publicClient: clients.publicClient },
      pause: (reason) =>
        pauseController.pause(reason as Parameters<typeof pauseController.pause>[0]),
    });
    stopRpcGuards = guards.stopAll;

    stopVaultTimeoutWatch = await verifyAndWatchVaultTimeoutAlignment({
      publicClient: clients.publicClient,
      vaultAddress: config.vaultAddress,
      operatorAddress: clients.operatorAccount.address,
      expectedEmergencyTimeoutBlocks: config.reaperEmergencyTimeoutBlocks,
    });
  } catch (err) {
    logger.error('rpc:connection_failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
  }

  // ── Nonce queue ── wired after Redis (volume cap) but before it connects.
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

  const redis = await connectRedis({ redisUrl: config.redisUrl, nodeEnv: config.nodeEnv });

  const {
    fencingToken,
    bus,
    checkpointStore,
    matchmaking,
    playerMutex,
    compensationMonitor,
    stopDlqMonitor,
  } = createWorkerRuntime({ redis, nonceQueue });

  // ── WS resume tokens ──────────────────────────────────────────────
  const resumeTokenStore = redis ? createResumeTokenStore(redis) : undefined;

  // ── Core services ─────────────────────────────────────────────────
  // D2: fail-closed — NonceManager requires Redis
  if (!redis) {
    throw new Error('NonceManager requires Redis — service unavailable');
  }
  const nonceManager = new NonceManager(redis);

  // ── Redis slow-command log ────────────────────────────────────────
  // The datastore's own "slow query log": configured at boot (best effort) and
  // read every interval, emitting one event per new slow command. See
  // infra/redis-slowlog.ts for why a managed Redis may refuse CONFIG and why that
  // must not stop the worker.
  const slowlogConfig = resolveSlowlogConfig(process.env);
  const slowlogLog = (payload: Record<string, unknown>): void => {
    const { action, level, ...rest } = payload;
    const name = typeof action === 'string' ? action : 'redis:slowlog';
    if (level === 'warn') logger.warn(name, rest);
    else logger.info(name, rest);
  };
  const slowlogReporter =
    slowlogConfig === undefined
      ? undefined
      : createSlowlogReporter({ redis, config: slowlogConfig, log: slowlogLog });
  if (slowlogConfig !== undefined) {
    await configureSlowlog(redis, slowlogConfig, slowlogLog);
    slowlogReporter?.start();
  }
  const siweVerifier = new SiweVerifier(nonceManager, config);
  const sessions = new SessionManager();
  const duelState = new DuelStateManager();
  // Vault and randomness adapters implement the port interfaces.
  const vaultAdapter = new ViemVaultAdapter({
    publicClient: clients.publicClient,
    walletClient: clients.walletClient,
    nonceQueue,
    cfg: config,
    account: clients.operatorAccount,
  });
  const randomnessAdapter = new ViemRandomnessAdapter({
    publicClient: clients.publicClient,
    walletClient: clients.walletClient,
    nonceQueue,
    cfg: config,
    account: clients.operatorAccount,
  });
  const clock = systemClock;

  const duelCreator = new DuelCreator(vaultAdapter, randomnessAdapter, clock, config);

  // ── Draw-seed service (shared by chess + pong) ───────────────────
  const drawSeedService: DrawSeedService = new DrawSeedServiceImpl({
    duelCreator,
    duelState,
    publicClient: clients.publicClient,
    cfg: config,
  });

  // ── Chess subsystem ───────────────────────────────────────────────
  const { chessManager, chessBot, clockTicker, orphanHandler, engineDetectionDrain } =
    bootstrapChess({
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
    redis,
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
    redis ?? undefined,
    config.vrfUseXstate,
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

  // Recover stuck transactions from in-flight state. Best-effort: failure
  // does not abort boot — the stuck txs will be caught by the reaper later.
  try {
    const cancelled = await nonceQueue.recoverStuckTransactions();
    logger.info('nonce:stuck_recovery', {
      cancelled,
      hint: cancelled > 0 ? 'Cancelled stuck nonce gaps on startup.' : 'No stuck txs found.',
    });
  } catch (err) {
    logger.error('nonce:stuck_recovery_failed', {
      error: err instanceof Error ? err.message : String(err),
      hint: 'Stuck-tx recovery failed; the reaper will catch stuck txs later.',
    });
  }

  if (redis) {
    await reconcileQueues(
      matchmaking,
      redis,
      clients.publicClient,
      config.vaultAddress as `0x${string}`,
    );
  }

  // Resume pending draw-seed resolutions after reconcileDuelState (needs accurate state).
  if (redis) {
    const pendingSeeds = await duelState.scanRedisPendingDrawSeeds();
    for (const { duelId } of pendingSeeds) {
      await drawSeedService.resumePendingDraw(duelId);
    }
  }

  // Resolvers start AFTER event replay and recovery to prevent nonce desync.
  const chessResolver = new ChessResolver(duelCreator, duelState, drawSeedService);
  chessResolver.start(bus);

  // @security The pong resolver settles duels on-chain via DuelCreator. Starting BEFORE
  // replay would cause the same nonce desync as chess.
  pong.resolver.start(bus);

  // ── WS server ─────────────────────────────────────────────────────
  const onAuthenticated = createReauthHandler({ sessions });

  const wsServer = new WsServer(healthServer.httpServer, {
    config,
    sessions,
    siweVerifier,
    matchmaking,
    duelCreator,
    duelState,
    nonceManager,
    redis, // optional in HandlerDeps; handler-deps-wiring.test.ts pins this line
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

  const { duelReaper, orphanKeeper, matchmakingTick, balanceMonitor, stopPendingSweep } =
    startBackgroundServices({
      redis,
      matchmaking,
      sessions,
      duelState,
      duelCreator,
      // The reaper refunds with this client, so it must be able to write. The
      // plain publicClient cannot, and the reaper threw "a read-only client
      // cannot refund a duel" on every expiry attempt instead of returning
      // money. publicActions adds the reads a wallet client lacks, so one client
      // serves both halves, and the type assertion below makes a regression a
      // build failure rather than a 3 a.m. surprise.
      publicClient: ((): typeof clients.publicClient => {
        const reaperClient = clients.walletClient.extend(publicActions);
        const canRefund: ReaperWriter = reaperClient;
        void canRefund;
        return reaperClient as unknown as typeof clients.publicClient;
      })(),
      operatorAddress: clients.operatorAccount.address,
      pauseController,
      config,
    });

  // ── Ready ─────────────────────────────────────────────────────────
  healthServer.setState('ready');

  const stopVrfOracle = await startVrfOracleIfConfigured(clients);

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
  // Hard-exit watchdog: force-exit if graceful shutdown hangs past drainingSeconds - 2s.
  const shutdown = createShutdownHandler({
    timeoutMs: (config.drainingSeconds - 2) * 1000,
    onStart: (signal) => logger.info('worker:shutdown_start', { signal }),
    steps: async () => {
      stopRpcGuards?.();
      stopVaultTimeoutWatch?.();
      healthServer.setState('draining');
      cancelAllBotTimers();
      duelReaper.stop();
      orphanKeeper?.stop();
      matchmakingTick?.stop();
      slowlogReporter?.stop();
      stopPendingSweep();
      balanceMonitor.stop();
      pauseController.resume('OPERATOR_BALANCE_EMERGENCY');
      await shutdownPongBootstrap(pong);
      chessResolver.stop();
      clockTicker.stop();
      chessBot.shutdown();
      orphanHandler.shutdown();
      chessManager.shutdown();

      // Drain in-flight engine analysis jobs before closing chess manager.
      await engineDetectionDrain?.();

      sessions.closeAll(CLOSE_CODES.SERVER_SHUTDOWN, 'Server shutting down');
      heartbeat.stop();
      clearInterval(cleanupTimer);
      await nonceQueue.drain(20_000);
      eventListener.stop();
      statsBroadcaster.stop();
      deliveryManager.clear();
      compensationMonitor.stop();
      stopDlqMonitor?.();
      bus.removeAllListeners();

      // Drain bulkheads before closing WS connections so in-flight RPC
      // calls are rejected (not hung during WS teardown).
      await stopAllBulkheads(10_000);

      if (redis) await disconnectRedis();
      wsServer.close();
      await healthServer.close();
      healthServer.httpServer.closeIdleConnections();

      // Last, after every producer of spans has stopped: exports the batched
      // spans and the final metric interval before the process exits. Without
      // it a redeploy silently discards the window an operator wants most.
      await shutdownTelemetry();
      stopVrfOracle?.();
    },
  });

  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));
}
