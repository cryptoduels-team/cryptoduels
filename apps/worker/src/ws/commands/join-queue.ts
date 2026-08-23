/**
 * Command: queue:join — player joins the matchmaking queue.
 *
 * Responsibilities:
 *   1. Validate tier
 *   2. Add to matchmaking queue (with stale-state recovery)
 *   3. Try immediate match
 *   4. If match: trigger duel creation saga
 *   5. If no match: schedule bot opponent
 */

import crypto from 'node:crypto';
import { TIERS } from '@cryptoduels/shared/src/constants/tiers.js';
import { DuelStatus, GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { ServerMessage } from '@cryptoduels/shared/src/types/message.js';
import { parseEventLogs } from 'viem';
import type { PublicClient } from 'viem';
import { logger } from '../../logger.js';
import { handleDuelCreated } from '../../events/commands/created.js';
import { cancelBotMatch, scheduleBotMatch } from '../../matchmaking/bot.js';
import { cancelQueueTimeout, restartQueueTimeout } from '../../matchmaking/queue-timeout.js';
import { QUEUE_KEY } from '../../matchmaking/redis-queue-keys.js';
import { vaultAbi } from '../../operator/abi.js';
import type { HandlerDeps } from '../handlers.js';
import { sendError, sendMessage } from '../handlers.js';
import { createDuelSaga, generateMatchEventKey, type SagaDeps } from '../saga/create-duel-saga.js';
import type { AuthenticatedWebSocket } from '../types.js';

/** Valid GameType numeric values, derived from the shared enum. */
const VALID_GAME_TYPES = new Set<number>(Object.values(GameType));

export async function handleJoinQueue(
  ws: AuthenticatedWebSocket,
  payload: { tier: number; gameType?: number; correlationId?: string },
  deps: HandlerDeps,
): Promise<void> {
  if (!ws.address) return;

  // Anti-spam: prevent rapid queue Joins. SET NX with 2s TTL is idempotent —
  // second call within window returns null, rejecting the duplicate.
  if (deps.redis) {
    const ok = await (deps.redis as { set: (...args: unknown[]) => unknown }).set(
      `cryptoduels:mm:cooldown:${ws.address}`,
      '1',
      'NX',
      'EX',
      2,
    );
    if (ok !== 'OK') {
      sendError(ws, 'COOLDOWN_ACTIVE');
      return;
    }
  }

  const tier = TIERS.find((t) => t.id === payload.tier);
  if (!tier) {
    sendError(ws, 'INVALID_TIER');
    return;
  }

  // Instant mode: client omits gameType. The worker queue assigns a concrete
  // game once per pair at `tryMatch` time, NOT once per player at join time
  // (engram #1681 — per-player picking caused ~67% no-match rate).
  let gameType: GameType | undefined;
  if (payload.gameType === undefined) {
    gameType = undefined;
  } else {
    if (!VALID_GAME_TYPES.has(payload.gameType)) {
      sendError(ws, 'CHOICE_INVALID');
      return;
    }
    gameType = payload.gameType as GameType;
  }

  // Use player mutex when available (Redis) to prevent race conditions
  const mutex = deps.playerMutex;
  if (mutex) {
    const release = await mutex.acquire(ws.address);
    if (!release) {
      sendError(ws, 'RATE_LIMITED');
      return;
    }
    try {
      await doJoinQueue(ws, tier.id, gameType, payload.correlationId, deps);
    } finally {
      await release();
    }
  } else {
    await doJoinQueue(ws, tier.id, gameType, payload.correlationId, deps);
  }
}

async function doJoinQueue(
  ws: AuthenticatedWebSocket,
  tierId: number,
  gameType: GameType | undefined,
  correlationId: string | undefined,
  deps: HandlerDeps,
): Promise<void> {
  if (!ws.address) return;

  // @security Matchmaking pause gate — if the operator wallet is in EMERGENCY
  // (below 0.1 RON), reject new queue joins. Players already in queue are not
  // affected. LEAVE_QUEUE is always allowed regardless of pause state.
  if (deps.pauseController?.isPaused()) {
    sendError(ws, 'INTERNAL_ERROR');
    logger.warn('queue:join_rejected_paused', {
      address: ws.address,
      reason: deps.pauseController.getReason(),
    });
    return;
  }

  // @security S7 — Vault balance gate (escrow read).
  //   Reads `vault.balances(player)` and rejects with INSUFFICIENT_BALANCE
  //   when below `tier.entryAmount`. Address taken from authenticated `ws`
  //   (never from client payload) to prevent spoofing. Fail-open on RPC
  //   error: queueing proceeds and `createDuel` re-checks on-chain at
  //   match time, so an underfunded player still cannot enter a duel.
  const tier = TIERS.find((t) => t.id === tierId);
  if (tier) {
    try {
      const balance = await deps.publicClient.readContract({
        address: deps.config.vaultAddress as `0x${string}`,
        abi: vaultAbi,
        functionName: 'balances',
        args: [ws.address as `0x${string}`],
      });
      if ((balance as bigint) < tier.entryAmount) {
        sendError(ws, 'INSUFFICIENT_BALANCE');
        return;
      }
    } catch (err) {
      logger.warn('balance_check_failed', {
        address: ws.address,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  let result = await deps.matchmaking.addPlayer(ws.address, tierId, gameType);

  // Stale-state recovery: if rejected with ALREADY_IN_DUEL, verify on-chain
  if (!result.success && result.errorCode === 'ALREADY_IN_DUEL') {
    try {
      const onChainInDuel = await deps.publicClient.readContract({
        address: deps.config.vaultAddress as `0x${string}`,
        abi: vaultAbi,
        functionName: 'inDuel',
        args: [ws.address as `0x${string}`],
      });
      if (!onChainInDuel) {
        logger.info('duel:stale_state_detected', {
          address: ws.address,
          action: 'clearing_stale_duel',
        });
        deps.duelState.clearPlayerDuels(ws.address);
        await deps.matchmaking.clearDuel(ws.address);
        result = await deps.matchmaking.addPlayer(ws.address, tierId, gameType);
      } else if (!deps.duelState.hasActiveDuel(ws.address)) {
        // Decision #2: Player is on-chain in a duel but worker has no record.
        // Read lastActiveDuelId + duels(duelId) to reconstruct the duel state,
        // add it to duelState, and notify the player (match:found pattern)
        // instead of sending ALREADY_IN_DUEL error.
        const lastDuelIdRaw = await deps.publicClient.readContract({
          address: deps.config.vaultAddress as `0x${string}`,
          abi: vaultAbi,
          functionName: 'lastActiveDuelId',
          args: [ws.address as `0x${string}`],
        });
        const lastDuelId = (lastDuelIdRaw as bigint) || 0n;

        if (lastDuelId === 0n) {
          // on-chain says inDuel=true but no active duel to reconstruct
          // → leave error as-is
        } else {
          const duelData = await deps.publicClient.readContract({
            address: deps.config.vaultAddress as `0x${string}`,
            abi: vaultAbi,
            functionName: 'duels',
            args: [lastDuelId],
          });

          if (duelData && Array.isArray(duelData)) {
            // Validate on-chain data before casting to prevent runtime errors.
            const dPlayer1 = duelData[0] as `0x${string}`;
            const dPlayer2 = duelData[1] as `0x${string}`;
            const dAmount = duelData[2] as bigint;
            const dGameType = duelData[3] as GameType;
            const dTierId = duelData[4] as number;
            const dStatus = duelData[5] as number;

            // Guard: ensure player addresses are valid 0x-prefixed hex strings
            // and amount/status have expected types before trusting them.
            const isPlayerAddr = (v: unknown) =>
              typeof v === 'string' && v.startsWith('0x') && v.length >= 42;
            if (
              !isPlayerAddr(dPlayer1) ||
              !isPlayerAddr(dPlayer2) ||
              typeof dAmount !== 'bigint' ||
              typeof dStatus !== 'number'
            ) {
              logger.warn('duel:reconstruct_invalid_onchain_data', {
                address: ws.address,
                duelId: lastDuelId.toString(),
                dPlayer1,
                dPlayer2,
                dAmount,
                dStatus,
              });
              // Do NOT reconstruct — fall through to sendError(ALREADY_IN_DUEL).
            } else if (dStatus !== DuelStatus.ACTIVE) {
              logger.warn('duel:reconstruct_skip_not_active', {
                address: ws.address,
                duelId: lastDuelId.toString(),
                dStatus,
              });
              // Do NOT reconstruct — fall through to sendError(ALREADY_IN_DUEL).
            } else {
              const workerDuel = {
                duelId: lastDuelId,
                player1: dPlayer1,
                player2: dPlayer2,
                gameType: dGameType,
                tierId: dTierId,
                entryAmount: dAmount,
                status: 'ACTIVE' as const,
                seed: null,
                winner: null as `0x${string}` | null,
                createdAt: Date.now(),
                resolvedAt: null,
              };

              deps.duelState.addDuel(workerDuel);

              const matchFound = {
                type: 'match:found' as const,
                correlationId: correlationId ?? crypto.randomUUID(),
                payload: {
                  duelId: lastDuelId.toString(),
                  opponent: dPlayer1 === ws.address ? dPlayer2 : dPlayer1,
                  gameType: dGameType,
                  entryAmount: dAmount.toString(),
                },
              };
              if (deps.deliveryManager) {
                deps.deliveryManager.trackCritical(ws.address as `0x${string}`, matchFound);
              } else {
                deps.sessions.notifyPlayer(ws.address as `0x${string}`, matchFound);
              }

              logger.info('duel:reconstructed_from_onchain', {
                address: ws.address,
                duelId: lastDuelId.toString(),
              });

              // Player is now tracked — return early to avoid sendError(ALREADY_IN_DUEL).
              // The reconstructed duel will be played out normally.
              return;
            }
          }
        }
      }
    } catch (err) {
      logger.error('duel:on_chain_check_failed', {
        address: ws.address,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Auto-leave old queue and retry: handles cancel race, unmount without
  // queue:leave, WS reconnect losing the leave message, rapid navigation.
  if (!result.success && result.errorCode === 'ALREADY_IN_QUEUE') {
    const queueInfo = await deps.matchmaking.getPlayerQueueInfo(ws.address);
    if (queueInfo) {
      cancelBotMatch(queueInfo.tierId, queueInfo.gameType);
    }
    await deps.matchmaking.removePlayer(ws.address);

    // Emit MatchmakingUpdated for the OLD queue so lobby clients update depth
    if (queueInfo) {
      deps.bus?.emit('MatchmakingUpdated', {
        tierId: queueInfo.tierId,
        gameType: queueInfo.gameType,
        queueDepth: await deps.matchmaking.queueDepth(queueInfo.tierId, queueInfo.gameType),
      });

      // Notify client they left the old queue before joining the new one
      sendMessage(ws, {
        type: 'queue:left',
        payload: { tier: queueInfo.tierId, gameType: queueInfo.gameType },
      });
    }

    logger.info('queue:auto_leave_and_retry', {
      address: ws.address,
      oldQueue: queueInfo ? `tier${queueInfo.tierId}_game${queueInfo.gameType}` : 'unknown',
      newQueue: `tier${tierId}_game${gameType}`,
    });

    result = await deps.matchmaking.addPlayer(ws.address, tierId, gameType);
    if (!result.success) {
      sendError(ws, result.errorCode ?? 'MATCHMAKING_ERROR');
      return;
    }
  }

  if (!result.success) {
    sendError(ws, result.errorCode);
    return;
  }

  // Echo the client's correlationId if present; otherwise omit the field.
  // The client uses this to match responses to requests.
  sendMessage(ws, {
    type: 'queue:joined',
    // biome-ignore lint/suspicious/noExplicitAny: correlationId is conditionally added per the echo protocol
    ...(correlationId ? { correlationId } : {}),
    payload: { gameType, tier: tierId, position: result.position },
  } as ServerMessage);

  // Push current position via ZRANK so the client sees real-time ordering.
  try {
    await pushPositionToPlayer(ws.address, tierId, gameType, deps);
  } catch (err) {
    logger.error('matchmaking:position_push_error', {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  // Emit MatchmakingUpdated for stats broadcaster
  deps.bus?.emit('MatchmakingUpdated', {
    tierId,
    gameType,
    queueDepth: await deps.matchmaking.queueDepth(tierId, gameType),
  });

  // Try immediate match
  const matched = await deps.matchmaking.tryMatch(tierId, gameType);
  const sharedDeps = {
    matchmaking: deps.matchmaking,
    duelCreator: deps.duelCreator,
    sessions: deps.sessions,
    publicClient: deps.publicClient,
    config: deps.config,
  };
  if (matched) {
    // Use the queue's gameType (may be undefined for instant) to cancel the
    // matching bot timer; use matched.gameType (concrete) for downstream saga.
    cancelBotMatch(tierId, gameType);
    cancelQueueTimeout(matched.player1);
    cancelQueueTimeout(matched.player2);
    const depsWithRequeue: SagaDeps = {
      ...deps,
      onCompensationRequeue: (tid: number, gt: GameType | undefined) =>
        scheduleBotMatch(tid, gt, sharedDeps),
      receiptCheck: async (txHash: string) => {
        try {
          const receipt = await deps.publicClient.waitForTransactionReceipt({
            hash: txHash as `0x${string}`,
            timeout: 15_000, // bounded — never hang the saga
          });
          return receipt.status === 'success' ? { status: 'success' as const } : { status: 'failure' as const };
        } catch {
          // RPC unavailable — trust-chain: saga must NOT compensate (Decision #3)
          logger.error('saga:receipt_check_rpc_error', { txHash });
          return null;
        }
      },
      // On receipt success, materialize the duel immediately by parsing the
      // DuelCreated event from the tx receipt and reusing handleDuelCreated.
      // This avoids the ~3.5 min EventProcessor lag in Saigon dRPC.
      // If this fails, the slow EventProcessor will catch up later and the
      // idempotency guard in handleDuelCreated prevents duplication.
      onReceiptSuccess: (txHash) => materializeDuelFromReceipt(deps, txHash),
    };
    const eventKey = generateMatchEventKey(
      matched.player1,
      matched.player2,
      matched.gameType,
      tierId,
    );
    await createDuelSaga(
      matched,
      matched.gameType,
      tierId,
      depsWithRequeue,
      { eventKey },
    );

    // Push position updates to all remaining players in the queue.
    pushPositionUpdatesToQueue(tierId, gameType, deps);
  } else {
    scheduleBotMatch(tierId, gameType, sharedDeps, ws.address);

    // Start max-wait timeout — fires if no match found within maxQueueWaitMs.
    // Capture address into a local so the async closure preserves narrowing
    // (ws.address is `0x${string} | undefined` on the WS type itself).
    const address = ws.address;
    restartQueueTimeout(
      address,
      async () => {
        const info = await deps.matchmaking.getPlayerQueueInfo(address);
        if (!info) return; // already matched or left — no-op
        await deps.matchmaking.removePlayer(address);
        cancelBotMatch(info.tierId, info.gameType);
        sendMessage(ws, {
          type: 'queue:timeout',
          payload: { tier: info.tierId, gameType: info.gameType },
        });
      },
      deps.config.maxQueueWaitMs,
    );
  }
}

async function materializeDuelFromReceipt(
  deps: HandlerDeps,
  txHash: string,
): Promise<void> {
  try {
    const receipt = await deps.publicClient.getTransactionReceipt({
      hash: txHash as `0x${string}`,
    });
    if (!receipt) {
      logger.warn('saga:onReceiptSuccess_noReceipt', { txHash });
      return;
    }
    const parsed = parseEventLogs({
      abi: vaultAbi,
      eventName: 'DuelCreated',
      logs: receipt.logs,
    });
    // viem infers the event shape from the ABI + eventName; the return is
    // an array of LogDescription objects with typed args.
    const duelEvent = parsed[0];
    if (!duelEvent?.args) {
      logger.warn('saga:onReceiptSuccess_noDuelCreated', { txHash });
      return;
    }
    await handleDuelCreated(
      {
        duelId: duelEvent.args.duelId,
        player1: duelEvent.args.player1 as `0x${string}`,
        player2: duelEvent.args.player2 as `0x${string}`,
        gameType: duelEvent.args.gameType as GameType,
        tierId: duelEvent.args.tierId as number,
        entryAmount: duelEvent.args.entryAmount as bigint,
      },
      { txHash, logIndex: duelEvent.logIndex },
      {
        duelState: deps.duelState,
        sessions: deps.sessions,
        bus: deps.bus,
        deliveryManager: deps.deliveryManager,
        publicClient: deps.publicClient,
        vaultAddress: deps.config.vaultAddress as `0x${string}`,
      },
    );
  } catch (err) {
    // Graceful degradation — EventProcessor will catch up later;
    // idempotency guard prevents duplication if both run.
    logger.warn('saga:onReceiptSuccess_failed', {
      txHash,
      error: err instanceof Error ? err.message : String(err),
      note: 'EventProcessor fallback will catch up',
    });
  }
}

async function pushPositionToPlayer(
  address: string | undefined,
  tierId: number,
  gameType: GameType | undefined,
  deps: HandlerDeps,
): Promise<void> {
  if (!deps.redis || !address) return;
  try {
    const rank = await (
      deps.redis as {
        zrank: (key: string, member: string) => Promise<number | null>;
      }
    ).zrank(QUEUE_KEY(tierId, gameType), address);
    if (rank === null) return;
    const message: ServerMessage = {
      type: 'queue:position_update',
      payload: { position: rank + 1 },
    };
    deps.sessions.notifyPlayer(address as `0x${string}`, message);
  } catch (err) {
    logger.error('matchmaking:position_push_error', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

async function pushPositionUpdatesToQueue(
  tierId: number,
  gameType: GameType | undefined,
  deps: HandlerDeps,
): Promise<void> {
  if (!deps.redis) return;
  try {
    const players = await (
      deps.redis as unknown as {
        zrange: (key: string, start: number, end: number) => Promise<string[]>;
      }
    ).zrange(QUEUE_KEY(tierId, gameType), 0, -1);
    if (players.length === 0) return;
    for (const addr of players) {
      try {
        const rank = await (
          deps.redis as {
            zrank: (key: string, member: string) => Promise<number | null>;
          }
        ).zrank(QUEUE_KEY(tierId, gameType), addr);
        if (rank !== null) {
          deps.sessions.notifyPlayer(addr as `0x${string}`, {
            type: 'queue:position_update' as const,
            payload: { position: rank + 1 },
          });
        }
      } catch (err) {
        // Individual position push failure — continue with remaining players.
        logger.error('matchmaking:position_push_error', {
          error: err instanceof Error ? err.message : String(err),
          addr,
        });
      }
    }
  } catch (err) {
    // ZRANGE failed — no position push, continue without blocking match flow.
    logger.error('matchmaking:position_push_queue_error', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
