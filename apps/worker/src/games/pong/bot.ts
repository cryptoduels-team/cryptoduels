/** PongBot — server-side AI opponent for Pong duels (T16 / REQ-W8, REQ-T5). */

import {
  FIELD_HEIGHT,
  FIELD_WIDTH,
  PADDLE_HEIGHT,
  PADDLE_MARGIN,
} from '@cryptoduels/shared/games/pong/physics';
import { mulberry32 } from '@cryptoduels/shared/games/pong/rng';
import type { PongInput } from '@cryptoduels/shared/games/pong/types';
import { logger } from '../../logger.js';
import type { PongGameState } from './types.js';

export type BotDifficulty = 'easy' | 'normal' | 'hard';

export interface PongBotConfig {
  readonly difficulty: BotDifficulty;
}

interface PendingReaction {
  readyAtNs: bigint;
  targetY: number;
  sequenceNumber: number;
  /** True once the first emission of this approach has been logged. */
  logged: boolean;
  /** Aim error (game units) drawn ONCE per approach — re-predictions reuse
   *  it so the target tracks geometry smoothly without fresh noise. */
  aimError: number;
}

interface BotGameState {
  prng: () => number;
  pending: PendingReaction | null;
  lastBallVxSign: number;
  lastSeqNumber: number;
  lastEmitNs: bigint; // Throttle emissions to ~30Hz (design §5.5)
  /** Ball position at the last prediction — re-predict only when it moved. */
  lastPredictX: number;
  lastPredictY: number;
  lastPredictNs: bigint;
}

interface DifficultyParams {
  reactionDelayMs: number;
  noiseSigma: number;
}

// Sigma: P(|N(0,σ)| ≤ PADDLE_HEIGHT/2) ≈ accuracy target (easy 70%, normal 90%, hard 99%)
const DIFFICULTY_PARAMS: Record<BotDifficulty, DifficultyParams> = {
  easy: { reactionDelayMs: 280, noiseSigma: PADDLE_HEIGHT * 0.48 },
  normal: { reactionDelayMs: 140, noiseSigma: PADDLE_HEIGHT * 0.31 },
  hard: { reactionDelayMs: 60, noiseSigma: PADDLE_HEIGHT * 0.15 },
};

const PADDLE_MIN_Y = PADDLE_HEIGHT / 2;
const PADDLE_MAX_Y = FIELD_HEIGHT - PADDLE_HEIGHT / 2;
const P2_PADDLE_X = FIELD_WIDTH - PADDLE_MARGIN - 6;
const VALID_DIFFICULTIES: BotDifficulty[] = ['easy', 'normal', 'hard'];

/** Re-predict at most every 100 ms while the ball is approaching. Keeps the
 *  bot reactive to wall bounces and re-serves without jittering the target
 *  when the ball state is static between ticks. */
const REPREDICT_INTERVAL_NS = 100_000_000n;
/** Minimum ball displacement (game units) since the last prediction before
 *  a re-prediction is worth a fresh noise draw. */
const REPREDICT_MIN_DELTA = 1;

/**
 * Box-Muller Gaussian noise. Always consumes exactly 2 prng() calls regardless
 * of sigma, preserving PRNG stream alignment across all difficulty levels.
 *
 * IMPORTANT: Math.log/sqrt/cos precision is V8-implementation-defined.
 * Cross-Node-version output may differ in low bits. Node 22 LTS pinned in
 * Dockerfile/railway.toml is treated as security-sensitive for bot determinism.
 *
 * Exported for golden-value regression test (Cat-C.1). Do NOT use outside tests.
 */
export function gaussianNoise(prng: () => number, sigma: number): number {
  const u1 = Math.max(1e-10, prng());
  const u2 = prng();
  if (sigma === 0) return 0; // Consume both draws before short-circuit
  const z0 = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return z0 * sigma;
}

export class PongBot {
  readonly config: PongBotConfig;
  private readonly params: DifficultyParams;
  private readonly perGame = new Map<bigint, BotGameState>();

  constructor(config: PongBotConfig) {
    this.config = config;
    this.params = DIFFICULTY_PARAMS[config.difficulty];
  }

  /** Returns synthetic paddle input when reaction delay has elapsed; null otherwise. */
  computeInput(game: PongGameState, currentTimeNs: bigint): PongInput | null {
    if (game.status !== 'active') return null;

    const slot = game.botSlot ?? 2;
    const botState = this.getOrCreateBotState(game, slot);
    const currentVxSign = Math.sign(game.ball.vx);
    const towardBot = slot === 2 ? currentVxSign > 0 : currentVxSign < 0;

    if (!towardBot) {
      if (currentVxSign !== botState.lastBallVxSign) {
        botState.lastBallVxSign = currentVxSign;
      }
      botState.pending = null;
      return null;
    }

    // Ball is approaching: predict on approach start, then re-predict on a
    // throttled cadence whenever the ball actually moved. Sign changes alone
    // are NOT sufficient — a re-serve after a miss keeps the same vx sign
    // and would otherwise freeze the bot for the rest of the game.
    const ballMovedSincePredict =
      Math.abs(game.ball.x - botState.lastPredictX) > REPREDICT_MIN_DELTA ||
      Math.abs(game.ball.y - botState.lastPredictY) > REPREDICT_MIN_DELTA;
    const repredictThrottleElapsed =
      currentTimeNs - botState.lastPredictNs >= REPREDICT_INTERVAL_NS;

    if (!botState.pending || (ballMovedSincePredict && repredictThrottleElapsed)) {
      if (botState.pending) {
        // Re-prediction mid-approach: recompute the GEOMETRY only and reuse
        // the aim error drawn at approach start. The target tracks the ball
        // smoothly instead of jittering with a fresh noise draw on every
        // re-prediction, and the difficulty sigma keeps its calibrated
        // per-approach meaning. A non-finite trajectory keeps the previous
        // target — no redraw, no NaN propagation.
        const reflected = this.reflectRawY(this.trajectoryRawY(game, slot));
        if (Number.isFinite(reflected)) {
          botState.pending.targetY = this.clampAim(reflected + botState.pending.aimError);
        }
      } else {
        const delayNs = BigInt(Math.round(this.params.reactionDelayMs * 1_000_000));
        // Approach start: draw the aim error ONCE (gaussianNoise always
        // consumes exactly 2 prng draws, preserving PRNG stream alignment).
        // PRNG stream contract: this prng is BOT-INTERNAL (independent from
        // the physics rngByDuel and the replay hash), seeded per game+slot.
        // Consumption happens at exactly one point — approach start — so a
        // code change that adds/removes consumption shifts the bot's noise
        // sequence but never crosses the physics/replay determinism
        // boundary.
        const aimError = gaussianNoise(botState.prng, this.params.noiseSigma);
        const reflected = this.reflectRawY(this.trajectoryRawY(game, slot));
        const targetY = Number.isFinite(reflected)
          ? this.clampAim(reflected + aimError)
          : slot === 1
            ? game.p1Y
            : game.p2Y;
        botState.pending = {
          readyAtNs: currentTimeNs + delayNs,
          targetY,
          sequenceNumber: botState.lastSeqNumber + 1,
          logged: false,
          aimError,
        };
        botState.lastEmitNs = 0n; // Reset for the new approach
      }
      botState.lastPredictX = game.ball.x;
      botState.lastPredictY = game.ball.y;
      botState.lastPredictNs = currentTimeNs;
    }
    botState.lastBallVxSign = currentVxSign;

    if (botState.pending && currentTimeNs >= botState.pending.readyAtNs) {
      const emitIntervalNs = 33_333_333n; // ~30 Hz (1/30 s in nanoseconds)
      if (currentTimeNs - botState.lastEmitNs >= emitIntervalNs) {
        botState.lastEmitNs = currentTimeNs;
        const pending = botState.pending;
        const sequenceNumber = ++botState.lastSeqNumber;
        // First emission of this approach — log for production evidence (design §5.5)
        if (!pending.logged) {
          pending.logged = true;
          const currentY = slot === 1 ? game.p1Y : game.p2Y;
          logger.info('pong:bot_approach', {
            duelId: game.duelId,
            slot,
            targetY: pending.targetY,
            currentY,
            delta: pending.targetY - currentY,
          });
        }
        return {
          playerSlot: slot,
          sequenceNumber,
          paddleY: pending.targetY,
          receivedAtNs: currentTimeNs,
        };
      }
    }

    return null;
  }

  forgetGame(duelId: bigint): void {
    this.perGame.delete(duelId);
  }

  static fromEnv(env: NodeJS.ProcessEnv): PongBot {
    const raw = env.PONG_BOT_DIFFICULTY;
    if (!raw) return new PongBot({ difficulty: 'normal' });
    if (!VALID_DIFFICULTIES.includes(raw as BotDifficulty)) {
      logger.warn('pong:bot:invalid_difficulty', { value: raw, fallback: 'normal' });
      return new PongBot({ difficulty: 'normal' });
    }
    return new PongBot({ difficulty: raw as BotDifficulty });
  }

  private getOrCreateBotState(game: PongGameState, slot: 1 | 2): BotGameState {
    let s = this.perGame.get(game.duelId);
    if (!s) {
      // 0x9E3779B1 = Fibonacci hash multiplier — keeps the bot's slot PRNG
      // uncorrelated from the physics PRNG that PongGameManager owns in
      // `rngByDuel` (both are seeded by `game.seed`).
      const prng = mulberry32(game.seed + slot * 0x9e3779b1);
      s = {
        prng,
        pending: null,
        lastBallVxSign: 0,
        lastSeqNumber: 0,
        lastEmitNs: 0n,
        lastPredictX: 0,
        lastPredictY: 0,
        lastPredictNs: 0n,
      };
      this.perGame.set(game.duelId, s);
    }
    return s;
  }

  /** Raw trajectory Y at the slot's paddle plane. NaN when the ball is not
   *  moving toward that paddle. */
  private trajectoryRawY(game: PongGameState, slot: 1 | 2): number {
    const { ball } = game;
    // Paddle X centers match physics.ts paddle faces (± 6 u inset).
    const paddleX = slot === 2 ? P2_PADDLE_X : PADDLE_MARGIN + 6;
    const movingToward = slot === 2 ? ball.vx > 0 : ball.vx < 0;
    if (!movingToward) return Number.NaN;
    return ball.y + ball.vy * ((paddleX - ball.x) / ball.vx);
  }

  /** Fold a raw trajectory Y into the field with wall-bounce reflection. */
  private reflectRawY(rawY: number): number {
    const period = 2 * FIELD_HEIGHT;
    let m = rawY % period;
    if (m < 0) m += period;
    return m <= FIELD_HEIGHT ? m : period - m;
  }

  /** Clamp an aim target to the valid paddle range. */
  private clampAim(y: number): number {
    return Math.max(PADDLE_MIN_Y, Math.min(PADDLE_MAX_Y, y));
  }
}
