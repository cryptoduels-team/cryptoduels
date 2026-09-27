/**
 * Pong-specific event handlers extracted from `processor.ts` to keep both
 * modules under the 400 LoC convention.
 *
 * These functions consume on-chain event payloads and translate them into:
 *   - `PongGameManager.createGame` invocations (DuelCreated)
 *   - `pong:game_start` per-player critical messages (DuelCreated)
 *   - `pong:game_over` per-player critical messages (SkillDuelResolved / Draw)
 *   - `sessions.markGameType` / `clearGameType` for per-gameType backpressure
 *   - `pongManager.removeGame` after on-chain settlement (frees the 20-game cap)
 *
 * @security Money path. Every emission here corresponds to an on-chain event
 * that has ALREADY been confirmed by `EventListener`. Server cannot double-pay.
 *
 * Seed source: `crypto.getRandomValues` per duel — this is transitional. The
 * P4 milestone (see openspec/changes/pong-realtime-multiplayer) will switch
 * the seed to the on-chain VRF result so cross-client deterministic replay
 * verification becomes possible.
 */

import {
  BALL_SIZE,
  FIELD_HEIGHT,
  FIELD_WIDTH,
  GAME_DURATION_MS,
  INITIAL_BALL_SPEED,
  MAX_PADDLE_SPEED,
  PADDLE_HEIGHT,
  PADDLE_MARGIN,
  PADDLE_WIDTH,
  POINTS_TO_WIN,
  SPEED_INCREMENT,
} from '@cryptoduels/shared/src/games/pong/physics.js';
import { generateUlidBranded } from '@cryptoduels/shared/src/lib/ulid.js';
import type { PongGameManager } from '../games/pong/game-manager.js';
import { logger } from '../logger.js';
import type { DeliveryManager } from '../ws/delivery-manager.js';
import type { SessionManager } from '../ws/sessions.js';
import { type GameOverReason, humanReason, resolveReason } from './pong-reason.js';
import type { DuelCreatedArgs, SkillDuelDrawDecidedArgs, SkillDuelResolvedArgs } from './types.js';

/** Snapshot rate broadcast to clients (Hz). Mirrors PongLoop snapshot cadence. */
const SNAPSHOT_RATE_HZ = 30;

/**
 * Conservative ball max speed estimate for the `pong:game_start` envelope —
 * physics.ts has no explicit ceiling, so we derive `initial * increment^N`
 * with N=10 hits (~540 game-units/s) as a stable wire value. The runtime
 * engine still allows growth beyond this, but the client uses it as a hint
 * for prediction smoothing.
 */
const BALL_MAX_SPEED_ESTIMATE = INITIAL_BALL_SPEED * SPEED_INCREMENT ** 10;

/**
 * Frozen protocol shape — keeps the literal-typed wire fields out of the
 * call site. The constants module owns numeric truth; this object owns the
 * wire contract. `as const` is the single boundary cast.
 */
const PONG_PROTOCOL = {
  fieldDimensions: { width: 800, height: 500 },
  pointsToWin: 5,
  gameDurationMs: 60_000,
  snapshotRateHz: 30,
} as const;

/**
 * @security Generates the per-duel seed using crypto.getRandomValues — NEVER
 * Math.random/Date.now (predictable). See module header for the planned
 * on-chain VRF migration.
 */
function generateSeed(): number {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return arr[0] ?? 0;
}

interface PongCreateDeps {
  readonly pongManager: PongGameManager;
  readonly sessions: SessionManager;
  readonly deliveryManager?: DeliveryManager;
}

/**
 * @security Initialises a Pong game on the worker side after the on-chain
 * DuelCreated event lands. Emits `pong:game_start` per player via the
 * delivery manager (critical, ack-based retry) so the client has the seed
 * + side mapping before the first snapshot arrives.
 */
export function startPongDuel(
  args: DuelCreatedArgs,
  player1: `0x${string}`,
  player2: `0x${string}`,
  deps: PongCreateDeps,
): void {
  const duelIdStr = args.duelId.toString();
  try {
    const p1Ws = deps.sessions.get(player1);
    const p2Ws = deps.sessions.get(player2);
    const isBot = !p1Ws || !p2Ws;
    const seed = generateSeed();

    deps.pongManager.createGame({
      duelId: args.duelId,
      seed,
      p1Address: player1,
      p2Address: player2,
      p1Ws: p1Ws ?? null,
      p2Ws: p2Ws ?? null,
      startedAtNs: process.hrtime.bigint(),
      isBot,
    });

    // Mark sessions so notifyPlayer/notifyPlayers can apply the Pong-specific
    // 8KB backpressure threshold (chess default 64KB is too loose for 30Hz).
    deps.sessions.markGameType(player1, 'pong');
    deps.sessions.markGameType(player2, 'pong');

    const serverTimeMs = Date.now();
    // Runtime invariant: the physics constants must equal the wire-protocol
    // values. If `physics.ts` drifts (e.g. FIELD_WIDTH = 900), this throws
    // at startup of the next pong duel — fail loud rather than send a
    // mismatched payload silently.
    if (
      FIELD_WIDTH !== PONG_PROTOCOL.fieldDimensions.width ||
      FIELD_HEIGHT !== PONG_PROTOCOL.fieldDimensions.height ||
      POINTS_TO_WIN !== PONG_PROTOCOL.pointsToWin ||
      GAME_DURATION_MS !== PONG_PROTOCOL.gameDurationMs ||
      SNAPSHOT_RATE_HZ !== PONG_PROTOCOL.snapshotRateHz
    ) {
      throw new Error(
        'pong: physics constants drifted from PONG_PROTOCOL wire contract — update PONG_PROTOCOL',
      );
    }
    const paddleConfig = {
      width: PADDLE_WIDTH,
      height: PADDLE_HEIGHT,
      margin: PADDLE_MARGIN,
      maxSpeed: MAX_PADDLE_SPEED,
    };
    const ballConfig = {
      // BALL_SIZE / INITIAL_BALL_SPEED match the shared physics constants;
      // SPEED_INCREMENT is the per-hit multiplier (e.g. 1.06).
      size: BALL_SIZE,
      initialSpeed: INITIAL_BALL_SPEED,
      maxSpeed: BALL_MAX_SPEED_ESTIMATE,
      speedIncrement: SPEED_INCREMENT,
    };
    const baseStartPayload = {
      duelId: duelIdStr,
      seed,
      fieldDimensions: PONG_PROTOCOL.fieldDimensions,
      paddleConfig,
      ballConfig,
      pointsToWin: PONG_PROTOCOL.pointsToWin,
      gameDurationMs: PONG_PROTOCOL.gameDurationMs,
      snapshotRateHz: PONG_PROTOCOL.snapshotRateHz,
      serverTimeMs,
    } as const;

    const p1Start = {
      type: 'pong:game_start' as const,
      correlationId: generateUlidBranded(),
      payload: {
        ...baseStartPayload,
        side: 'left' as const,
        opponentAddress: player2,
      },
    };
    const p2Start = {
      type: 'pong:game_start' as const,
      correlationId: generateUlidBranded(),
      payload: {
        ...baseStartPayload,
        side: 'right' as const,
        opponentAddress: player1,
      },
    };

    if (deps.deliveryManager) {
      deps.deliveryManager.trackCritical(player1, p1Start);
      deps.deliveryManager.trackCritical(player2, p2Start);
    } else {
      deps.sessions.notifyPlayer(player1, p1Start);
      deps.sessions.notifyPlayer(player2, p2Start);
    }

    logger.info('event:pong_game_started', {
      action: 'pong_game_start',
      duelId: duelIdStr,
      seed,
      isBot,
      p1: player1,
      p2: player2,
    });
  } catch (err) {
    // @security FATAL: Pong init failed but duel exists on-chain. cancelDuel
    // requires CANCEL_DELAY blocks — operator must intervene manually.
    logger.error('event:pong_game_init_failed', {
      action: 'pong_game_init_error',
      duelId: duelIdStr,
      player1,
      player2,
      severity: 'FATAL',
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

interface PongResolveDeps {
  readonly pongManager?: PongGameManager;
  readonly sessions: SessionManager;
  readonly deliveryManager?: DeliveryManager;
  readonly endedGames?: Map<bigint, { reason: GameOverReason }>;
}

/**
 * Best-effort live-score read for the terminal `pong:game_over` payload.
 * The on-chain event lands AFTER the local engine has often already cleaned
 * up via the resolver path — in that case `getGameByPlayer` returns
 * undefined and we fall back to `0-0` so the wire shape stays stable.
 *
 * Same address is used to look up both players because manager keys both
 * `playerToGame` entries to the same game id; we only need one hit.
 */
function readFinalScore(
  pongManager: PongGameManager | undefined,
  anyPlayer: `0x${string}`,
): { p1: number; p2: number } {
  const game = pongManager?.getGameByPlayer(anyPlayer);
  const score = game?.state.score;
  return score ? { p1: score.p1, p2: score.p2 } : { p1: 0, p2: 0 };
}

/**
 * @security Emits `pong:game_over` to both players AFTER on-chain settlement,
 * then frees the manager slot and clears per-gameType backpressure marks.
 * Pong winner is mapped from the on-chain `winner` address → 'p1' | 'p2' using
 * the local duel record (already validated by EventProcessor).
 */
export function emitPongResolved(
  args: SkillDuelResolvedArgs,
  player1: `0x${string}`,
  player2: `0x${string}`,
  winner: `0x${string}`,
  deps: PongResolveDeps,
): void {
  const duelIdStr = args.duelId.toString();
  // @security If the on-chain winner address is neither participant, that is a
  // chain-level invariant violation (resolver already aborts with FATAL log).
  // Surface it here too so the wire payload does not silently mislabel a winner.
  if (winner !== player1 && winner !== player2) {
    logger.error('event:pong_winner_address_mismatch', {
      action: 'pong_winner_mismatch',
      duelId: duelIdStr,
      winner,
      player1,
      player2,
      severity: 'FATAL',
    });
  }
  const winnerSlot: 'p1' | 'p2' = winner === player1 ? 'p1' : 'p2';
  const finalScore = readFinalScore(deps.pongManager, player1);

  const { reason, source: reasonSource } = resolveReason(args.duelId, 'points', deps.endedGames);
  deps.endedGames?.delete(args.duelId); // best-effort cleanup (already handled by TTL, but eager is better)

  const gameOverPayload = {
    duelId: duelIdStr,
    winner: winnerSlot,
    reason,
    // SkillDuelResolvedArgs.replayHash is typed `0x${string}` at the event-type
    // boundary, matches the wire-shape literal exactly — no cast needed.
    replayHash: args.replayHash,
    finalScore,
    finalReason: humanReason(reason),
  };

  // @security Audit log on the wire emit path. `reason` field is UX-only
  // (on-chain settlement uses winnerIndex + replayHash), but logging which
  // reason was actually broadcast lets us reconcile against the endGame log
  // when a player disputes the displayed result. `reasonSource` makes cache
  // hit vs fallback explicit so we can detect TTL evictions or restart races.
  logger.info('event:pong_resolved_emit', {
    action: 'pong_resolved_emit',
    duelId: duelIdStr,
    winner: winnerSlot,
    reason,
    reasonSource,
    p1Score: finalScore.p1,
    p2Score: finalScore.p2,
  });

  if (deps.deliveryManager) {
    deps.deliveryManager.trackCritical(player1, {
      type: 'pong:game_over' as const,
      correlationId: generateUlidBranded(),
      payload: gameOverPayload,
    });
    deps.deliveryManager.trackCritical(player2, {
      type: 'pong:game_over' as const,
      correlationId: generateUlidBranded(),
      payload: gameOverPayload,
    });
  } else {
    deps.sessions.notifyPlayers([player1, player2], {
      type: 'pong:game_over' as const,
      correlationId: generateUlidBranded(),
      payload: gameOverPayload,
    });
  }

  deps.sessions.clearGameType(player1);
  deps.sessions.clearGameType(player2);
  // @security Defensive — frees the 20-game slot cap even if the local engine
  // already finished. Idempotent: removeGame is a no-op on unknown duelId.
  deps.pongManager?.removeGame(args.duelId);
}

/**
 * @security Pong draw decided on-chain via VRF. The VRF seed is the
 * decision mechanism. Emit `pong:game_over` with the VRF-decided winner
 * and Spanish RAE finalReason, then free the slot.
 */
export function emitPongDrawDecided(
  args: SkillDuelDrawDecidedArgs,
  player1: `0x${string}`,
  player2: `0x${string}`,
  winner: `0x${string}`,
  deps: PongResolveDeps,
): void {
  const duelIdStr = args.duelId.toString();
  const winnerSlot: 'p1' | 'p2' = winner === player1 ? 'p1' : 'p2';
  const finalScore = readFinalScore(deps.pongManager, player1);

  // Draw-decided Pong: reason reflects the VRF resolution path.
  const { reason: decidedReason, source: reasonSource } = resolveReason(
    args.duelId,
    'draw',
    deps.endedGames,
  );
  deps.endedGames?.delete(args.duelId);

  const drawPayload = {
    duelId: duelIdStr,
    winner: winnerSlot,
    reason: decidedReason,
    // SkillDuelDrawDecidedArgs.replayHash is typed `0x${string}` at the
    // event-type boundary, matches the wire-shape literal exactly.
    replayHash: args.replayHash,
    seed: args.seed.toString(),
    finalScore,
    finalReason: humanReason(decidedReason),
  };

  // @security Audit log mirroring the resolved path. Same rationale: `reason`
  // does not change settlement (already on-chain), but the broadcast value is
  // what players see — log it so disputes are reconcilable.
  logger.info('event:pong_draw_decided_emit', {
    action: 'pong_draw_decided_emit',
    duelId: duelIdStr,
    winner: winnerSlot,
    reason: decidedReason,
    reasonSource,
    p1Score: finalScore.p1,
    p2Score: finalScore.p2,
  });

  if (deps.deliveryManager) {
    deps.deliveryManager.trackCritical(player1, {
      type: 'pong:game_over' as const,
      correlationId: generateUlidBranded(),
      payload: drawPayload,
    });
    deps.deliveryManager.trackCritical(player2, {
      type: 'pong:game_over' as const,
      correlationId: generateUlidBranded(),
      payload: drawPayload,
    });
  } else {
    deps.sessions.notifyPlayers([player1, player2], {
      type: 'pong:game_over' as const,
      correlationId: generateUlidBranded(),
      payload: drawPayload,
    });
  }

  deps.sessions.clearGameType(player1);
  deps.sessions.clearGameType(player2);
  deps.pongManager?.removeGame(args.duelId);
}
