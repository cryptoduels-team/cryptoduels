/**
 * Command: queue:join — player joins the matchmaking queue.
 *
 * Responsibilities: validate tier, add to queue, try match, propose the money
 * commitment (ADR-0026: the pairing does not sign; each player signs their own
 * side), or schedule a bot opponent. Position updates are extracted to
 * position-updates.ts.
 *
 * The bot path is the one that runs the duel-creation saga, because a bot cannot
 * sign a commitment; see matchmaking/bot-queue-handler.ts.
 */

import { TIERS } from '@cryptoduels/shared/constants/tiers';
import { generateUlidBranded } from '@cryptoduels/shared/lib/ulid';
import type { GameType } from '@cryptoduels/shared/types/duel';
import { DuelStatus, SKILL_GAME_TYPES } from '@cryptoduels/shared/types/duel';
import type { ServerMessage } from '@cryptoduels/shared/types/message';
import { withAbortTimeout } from '../../concurrency/abort-signal-timeout.js';
import { logger } from '../../logger.js';
import { cancelBotMatch, executeBotMatch } from '../../matchmaking/bot.js';
import { hasLivePairing } from '../../matchmaking/pending-match.js';
import { cancelQueueTimeout, restartQueueTimeout } from '../../matchmaking/queue-timeout.js';
import { vaultAbi } from '../../operator/abi.js';
import { sendError, sendMessage } from '../send-messages.js';
import type { AuthenticatedWebSocket, HandlerDeps } from '../types.js';
import { pushPositionToPlayer, pushPositionUpdatesToQueue } from './position-updates.js';
import { proposeCommit } from './propose-commit.js';

/**
 * Valid skill-game values for queue:join — the only games a player may pick.
 * Instant games are assigned by the worker at pair time; the player never
 * chooses one, so they are excluded from this set.
 */
const VALID_GAME_TYPES = new Set<number>(SKILL_GAME_TYPES);

/** Type guard — valid 0x-prefixed hex address string (42+ chars). */
function isPlayerAddr(v: unknown): v is `0x${string}` {
  return typeof v === 'string' && v.startsWith('0x') && v.length >= 42;
}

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
      const balance = await withAbortTimeout(
        deps.publicClient.readContract({
          address: deps.config.vaultAddress as `0x${string}`,
          abi: vaultAbi,
          functionName: 'balances',
          args: [ws.address],
        }),
        3_000,
      );
      if (balance < tier.entryAmount) {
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

  if (!result.success && result.errorCode === 'ALREADY_IN_DUEL') {
    let stage = 'onchain';
    try {
      const onChainInDuel = await deps.publicClient.readContract({
        address: deps.config.vaultAddress as `0x${string}`,
        abi: vaultAbi,
        functionName: 'inDuel',
        args: [ws.address],
      });
      if (!onChainInDuel) {
        stage = 'pending_pairing';
        // ADR-0026: a live proposal means the pair is still signing, not stale.
        if (await hasLivePairing(deps.redis, ws.address)) {
          logger.info('duel:pairing_in_progress', { address: ws.address });
          sendError(ws, 'PAIRING_IN_PROGRESS');
          return;
        }
        logger.info('duel:stale_state_detected', {
          address: ws.address,
          action: 'clearing_stale_duel',
        });
        deps.duelState.clearPlayerDuels(ws.address);
        await deps.matchmaking.clearDuel(ws.address);
        result = await deps.matchmaking.addPlayer(ws.address, tierId, gameType);
      } else if (!deps.duelState.hasActiveDuel(ws.address)) {
        stage = 'reconstruct';
        // Decision #2: Player is on-chain in a duel but worker has no record.
        // Read lastActiveDuelId + duels(duelId) to reconstruct the duel state,
        // add it to duelState, and notify the player (match:found pattern)
        // instead of sending ALREADY_IN_DUEL error.
        const lastDuelIdRaw = await deps.publicClient.readContract({
          address: deps.config.vaultAddress as `0x${string}`,
          abi: vaultAbi,
          functionName: 'lastActiveDuelId',
          args: [ws.address],
        });
        const lastDuelId = lastDuelIdRaw || 0n;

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
            if (
              !isPlayerAddr(duelData[0]) ||
              !isPlayerAddr(duelData[1]) ||
              typeof duelData[2] !== 'bigint' ||
              typeof duelData[5] !== 'number'
            ) {
              logger.warn('duel:reconstruct_invalid_onchain_data', {
                address: ws.address,
                duelId: lastDuelId.toString(),
                dPlayer1: duelData[0],
                dPlayer2: duelData[1],
                dAmount: duelData[2],
                dStatus: duelData[5],
              });
            } else if (duelData[5] !== DuelStatus.ACTIVE) {
              logger.warn('duel:reconstruct_skip_not_active', {
                address: ws.address,
                duelId: lastDuelId.toString(),
                dStatus: duelData[5],
              });
            } else {
              const workerDuel = {
                duelId: lastDuelId,
                player1: duelData[0],
                player2: duelData[1],
                gameType: duelData[3] as GameType,
                tierId: duelData[4] as number,
                entryAmount: duelData[2],
                status: 'ACTIVE' as const,
                seed: null,
                winner: null as `0x${string}` | null,
                createdAt: Date.now(),
                resolvedAt: null,
              };

              deps.duelState.addDuel(workerDuel);

              const matchFound = {
                type: 'match:found' as const,
                correlationId: correlationId ?? generateUlidBranded(),
                payload: {
                  duelId: lastDuelId.toString(),
                  opponent: duelData[0] === ws.address ? duelData[1] : duelData[0],
                  gameType: duelData[3] as GameType,
                  entryAmount: duelData[2].toString(),
                },
              };
              if (deps.deliveryManager) {
                deps.deliveryManager.trackCritical(ws.address, matchFound);
              } else {
                deps.sessions.notifyPlayer(ws.address, matchFound);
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
      logger.error('duel:recovery_check_failed', {
        address: ws.address,
        stage,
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
      sendError(ws, result.errorCode);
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
  // Bot deps = same handler deps minus the WS bits. duelState + deliveryManager
  // + vaultAddress are REQUIRED so buildOnReceiptSuccess can materialize the
  // duel on receipt success in the bot path (match:found <2s, no EventProcessor
  // ~3.5 min lag). Omitting them compiles because BotDeps marks them optional,
  // but silently kills the fast-path and strands the escrow until the reaper.
  const sharedDeps = {
    matchmaking: deps.matchmaking,
    duelCreator: deps.duelCreator,
    sessions: deps.sessions,
    publicClient: deps.publicClient,
    config: deps.config,
    duelState: deps.duelState,
    deliveryManager: deps.deliveryManager,
    vaultAddress: deps.config.vaultAddress,
  };
  if (matched) {
    // Use the queue's gameType (may be undefined for instant) to cancel the
    // matching bot timer; use matched.gameType (concrete) for downstream saga.
    cancelBotMatch(tierId, gameType);
    cancelQueueTimeout(matched.player1);
    cancelQueueTimeout(matched.player2);
    // ADR-0026: the pairing no longer signs. Each player is told which side of
    // the commitment is theirs and signs it themselves; match:found still comes
    // only from a confirmed DuelCreated via the processor (property #7).
    proposeCommit(matched, {
      notifyPlayer: (address, message) => deps.sessions.notifyPlayer(address, message),
    });

    // Push position updates to all remaining players in the queue.
    pushPositionUpdatesToQueue(tierId, gameType, deps);
  } else {
    // Bot = plan C (odd/tasks/bot-fallback-liveness.md T1, study §5.4): NO
    // scheduled injection on join — the timer used to intercept the dynamic
    // rating window before two humans could pair (live defect, duels 28-31).
    // The bot fires ONLY when this human's max-wait expires (below).

    // Max-wait timeout — the liveness guarantee (constitution #6): when it
    // fires the player is offered the bot (consent #8, T2) and the bot is
    // injected via executeBotMatch. The offer-and-inject live in the shared
    // handler; this callback passes the WS so the offer reaches the player.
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
        // Liveness bot injection: the waiting human has been told their wait
        // expired; offer the bot (T2 adds the consent offer — until it lands,
        // executeBotMatch pairs directly, matching today's protocol).
        await executeBotMatch(info.tierId, info.gameType, sharedDeps);
      },
      deps.config.maxQueueWaitMs,
    );
  }
}
