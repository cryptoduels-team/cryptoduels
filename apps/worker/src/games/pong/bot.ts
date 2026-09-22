/** PongBot — server-side AI opponent for Pong duels (T16 / REQ-W8, REQ-T5). */

import {
  FIELD_HEIGHT,
  FIELD_WIDTH,
  PADDLE_HEIGHT,
  PADDLE_MARGIN,
} from '@cryptoduels/shared/src/games/pong/physics.js';
import { mulberry32 } from '@cryptoduels/shared/src/games/pong/rng.js';
import type { PongInput } from '@cryptoduels/shared/src/games/pong/types.js';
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
}

interface BotGameState {
  prng: () => number;
  pending: PendingReaction | null;
  lastBallVxSign: number;
  lastSeqNumber: number;
  lastEmitNs: bigint; // Throttle emissions to ~30Hz (design §5.5)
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

    if (currentVxSign !== botState.lastBallVxSign) {
      botState.lastBallVxSign = currentVxSign;
      // Predict when ball travels toward the bot's paddle.
      // Slot 2 (right edge): predict when vx > 0. Slot 1 (left edge): vx < 0.
      const towardBot = slot === 2 ? currentVxSign > 0 : currentVxSign < 0;
      if (towardBot) {
        const predictedY = this.predictBallY(game, botState.prng, slot);
        const delayNs = BigInt(Math.round(this.params.reactionDelayMs * 1_000_000));
        botState.pending = {
          readyAtNs: currentTimeNs + delayNs,
          targetY: predictedY,
          sequenceNumber: botState.lastSeqNumber + 1,
        };
        botState.lastEmitNs = 0n; // Reset for the new approach
      } else {
        botState.pending = null;
      }
    }

    if (botState.pending && currentTimeNs >= botState.pending.readyAtNs) {
      const emitIntervalNs = 33_333_333n; // ~30 Hz (1/30 s in nanoseconds)
      if (currentTimeNs - botState.lastEmitNs >= emitIntervalNs) {
        botState.lastEmitNs = currentTimeNs;
        const { targetY } = botState.pending;
        const sequenceNumber = ++botState.lastSeqNumber;
        // First emission of this approach — log for production evidence (design §5.5)
        if (sequenceNumber === botState.pending.sequenceNumber) {
          const currentY = slot === 1 ? game.p1Y : game.p2Y;
          logger.info('pong:bot_approach', {
            duelId: game.duelId,
            slot,
            targetY,
            currentY,
            delta: targetY - currentY,
          });
        }
        return {
          playerSlot: slot,
          sequenceNumber,
          paddleY: targetY,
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
      s = { prng, pending: null, lastBallVxSign: 0, lastSeqNumber: 0, lastEmitNs: 0n };
      this.perGame.set(game.duelId, s);
    }
    return s;
  }

  private predictBallY(game: PongGameState, prng: () => number, slot: 1 | 2): number {
    const { ball } = game;
    if (slot === 2) {
      // P2 paddle at right edge — predicts when ball moves right (vx > 0)
      if (ball.vx <= 0) return game.p2Y;
      const timeToReach = (P2_PADDLE_X - ball.x) / ball.vx;
      const rawY = ball.y + ball.vy * timeToReach;
      const noisy = rawY + gaussianNoise(prng, this.params.noiseSigma);
      return Math.max(PADDLE_MIN_Y, Math.min(PADDLE_MAX_Y, noisy));
    }
    // Slot 1 — mirror: paddle at left edge, predicts when ball moves left (vx < 0)
    const P1_PADDLE_X = PADDLE_MARGIN + 6; // matches physics.ts paddle X for left side
    if (ball.vx >= 0) return game.p1Y;
    const timeToReach = (P1_PADDLE_X - ball.x) / ball.vx;
    const rawY = ball.y + ball.vy * timeToReach;
    const noisy = rawY + gaussianNoise(prng, this.params.noiseSigma);
    return Math.max(PADDLE_MIN_Y, Math.min(PADDLE_MAX_Y, noisy));
  }
}
