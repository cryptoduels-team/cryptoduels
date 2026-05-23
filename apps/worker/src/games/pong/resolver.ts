/** PongResolver — bridges PongGameEnded events to on-chain settlement (T17 / @security funds path). */

import { setTimeout as sleep } from 'node:timers/promises';
import { getAddress, keccak256, toBytes, BaseError, ContractFunctionRevertedError } from 'viem';
import { mulberry32 } from '@cryptoduels/shared/src/games/pong/rng.js';
import type { PongReplayEntry } from '@cryptoduels/shared/src/games/pong/types.js';
import type { DuelCreator } from '../../duels/creator.js';
import type { DuelStateManager } from '../../duels/state.js';
import type { DomainEvents, TypedEventBus } from '../../infra/event-bus.js';
import { logger } from '../../logger.js';

// PongGameResult is the canonical type for the bus payload — same shape, no cast needed.
export type PongGameResult = DomainEvents['PongGameEnded'];

const MAX_RETRIES = 3;
const RETRY_BASE_MS = 1000;

/**
 * Replay-hash precision: paddleY is post-clamp float in game-units (pixels).
 * Quantize to 0.01 px (1/100) — well below paddle hit precision (FIELD_HEIGHT=500,
 * PADDLE_HEIGHT=80, ball radius ~8). This kills cross-V8 float-representation
 * divergence in JSON.stringify without sacrificing dispute resolution accuracy.
 */
const PADDLE_Y_QUANTUM = 100;

export class PongResolver {
  private unsubscribe: (() => void) | null = null;
  private aborter: AbortController = new AbortController();
  private readonly inflight: Set<Promise<void>> = new Set();

  constructor(
    private readonly duelCreator: DuelCreator,
    private readonly duelState: DuelStateManager,
  ) {}

  start(bus: TypedEventBus): void {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
      logger.warn('pong:resolver:double_start_unsubscribed_prior');
    }
    this.unsubscribe = bus.on('PongGameEnded', (payload) => {
      void this.resolve(payload);
    });
    logger.info('pong:resolver_started', { action: 'pong_resolver_start' });
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.aborter.abort();
    this.aborter = new AbortController(); // Reset for next start()
    logger.info('pong:resolver_stopped', { action: 'pong_resolver_stop' });
  }

  async drain(timeoutMs = 5000): Promise<void> {
    const racePromise = Promise.race([
      Promise.all(this.inflight),
      new Promise<void>((_, rej) =>
        setTimeout(() => rej(new Error('drain timeout')), timeoutMs),
      ),
    ]);
    try {
      await racePromise;
    } catch (err) {
      logger.warn('pong:resolver:drain_timeout', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  async resolve(result: PongGameResult): Promise<void> {
    const promise = this._resolve(result);
    this.inflight.add(promise);
    try {
      await promise;
    } finally {
      this.inflight.delete(promise);
    }
  }

  // @security Funds path. Guards: (1) idempotency — skip if duelState.status !== ACTIVE;
  // (2) sudden-death tiebreak — deterministic mulberry32(seed), logged with roll+winner;
  // (3) terminal reverts — NotSkillGame/DuelNotActive stop retries immediately;
  // (4) exhaustion — FATAL log with p1/p2/replayHash for manual recovery;
  // (5) abort — stop() cancels in-flight retries cleanly.
  private async _resolve(result: PongGameResult): Promise<void> {
    const duelIdStr = result.duelId.toString();

    // Cat-A.2: safe-closed idempotency guard — unknown duel is safe-skip, not proceed.
    const duel = this.duelState.getDuel(duelIdStr);
    if (!duel) {
      logger.warn('pong:resolver:duel_unknown', { duelId: duelIdStr });
      return;
    }
    if (duel.status !== 'ACTIVE') {
      logger.info('pong:resolver:skip_non_active', { duelId: duelIdStr, status: duel.status });
      return;
    }

    const replayHash = this.computeReplayHash(result.replayLog);

    let resolvedWinner = result.winner;
    if (result.reason === 'sudden_death' && result.winner === null) {
      const rng = mulberry32(result.seed);
      const roll = rng();
      const winnerIndex: 1 | 2 = roll < 0.5 ? 1 : 2;
      resolvedWinner = winnerIndex === 1 ? result.p1Address : result.p2Address;
      logger.info('pong:sudden_death_winner', {
        action: 'pong_sudden_death',
        duelId: duelIdStr,
        seed: result.seed,
        roll,
        winnerIndex,
        winner: resolvedWinner,
      });
    }

    // H3: hoist winnerIndex computation BEFORE retry loop — invariant violation is
    // not transient; re-computing inside the loop would waste retries on a FATAL condition.
    let winnerIndex: 1 | 2 | null = null;
    if (resolvedWinner !== null) {
      try {
        winnerIndex = this.getWinnerIndex(result.duelId, resolvedWinner);
      } catch (err) {
        logger.error('pong:resolver:winner_index_mismatch', {
          duelId: duelIdStr,
          winner: resolvedWinner,
          error: err instanceof Error ? err.message : String(err),
          severity: 'FATAL',
        });
        return; // No retry — invariant violation.
      }
    }

    let lastError = '';
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      // H4: abort check — stop() may have been called while we were sleeping between retries.
      if (this.aborter.signal.aborted) {
        logger.info('pong:resolver:aborted', { duelId: duelIdStr, attempt });
        return;
      }

      try {
        if (winnerIndex === null) {
          logger.info('pong:resolving_draw', {
            action: 'pong_resolve_draw',
            duelId: duelIdStr,
            reason: result.reason,
            attempt,
          });
          await this.duelCreator.resolveSkillDuelDraw(result.duelId, replayHash);
        } else {
          logger.info('pong:resolving_winner', {
            action: 'pong_resolve_winner',
            duelId: duelIdStr,
            winner: resolvedWinner,
            winnerIndex,
            reason: result.reason,
            attempt,
          });
          await this.duelCreator.resolveSkillDuel(result.duelId, winnerIndex, replayHash);
        }
        logger.info('pong:resolved_on_chain', { duelId: duelIdStr, attempt });
        return;
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);

        // M3/Cat-E.3: structured viem error matching first, substring fallback second.
        const errorName = this.extractRevertErrorName(err);

        if (errorName === 'NotSkillGame' || (!errorName && lastError.includes('NotSkillGame'))) {
          logger.error('pong:resolver:not_skill_game', {
            duelId: duelIdStr,
            severity: 'FATAL',
            lastError,
          });
          return; // No retry — contract config issue
        }

        if (errorName === 'DuelNotActive' || (!errorName && lastError.includes('DuelNotActive'))) {
          logger.warn('pong:resolver:duel_not_active', { duelId: duelIdStr, lastError });
          return; // Idempotent silent return
        }

        logger.error('pong:resolution_failed', {
          duelId: duelIdStr,
          attempt,
          maxRetries: MAX_RETRIES,
          error: lastError,
        });

        if (attempt < MAX_RETRIES) {
          // Cat-B.3: exponential backoff with ±20% jitter using crypto.getRandomValues.
          const baseDelay = RETRY_BASE_MS * 2 ** (attempt - 1);
          const jitter = baseDelay * 0.2 * (this.cryptoRandomFloat() * 2 - 1);
          const delay = Math.max(0, Math.round(baseDelay + jitter));

          try {
            // L3: node:timers/promises integrates cleanly with AbortController.
            await sleep(delay, undefined, { signal: this.aborter.signal });
          } catch {
            // AbortError thrown by sleep — resolver was stopped during backoff.
            logger.info('pong:resolver:aborted_during_backoff', { duelId: duelIdStr, attempt });
            return;
          }
        }
      }
    }

    logger.error('pong:resolution_exhausted', {
      action: 'pong_resolution_failed',
      duelId: duelIdStr,
      winner: result.winner,
      reason: result.reason,
      replayHash,
      lastError,
      p1Address: result.p1Address,
      p2Address: result.p2Address,
      severity: 'FATAL',
    });
  }

  /** Normalizes paddleY to centile integers before hashing for cross-V8 float determinism. */
  computeReplayHash(replayLog: PongReplayEntry[]): `0x${string}` {
    const tuples = replayLog.map((entry) => [
      entry.tick,
      entry.playerSlot,
      entry.sequenceNumber,
      Math.round(entry.paddleY * PADDLE_Y_QUANTUM),
    ]);
    return keccak256(toBytes(JSON.stringify(tuples)));
  }

  // Cat-A.1: normalize both sides to EIP-55 checksum to avoid case-mismatch false negatives.
  private getWinnerIndex(duelId: bigint, winner: `0x${string}`): 1 | 2 {
    const duel = this.duelState.getDuel(duelId.toString());
    if (!duel) throw new Error(`pong:resolver:duel_not_found:${duelId}`);

    const winnerChecksum = getAddress(winner);
    const p1Checksum = getAddress(duel.player1);
    const p2Checksum = getAddress(duel.player2);

    if (p1Checksum === winnerChecksum) return 1;
    if (p2Checksum === winnerChecksum) return 2;
    throw new Error(`pong:resolver:winner_not_in_duel:${winner} not in [${duel.player1}, ${duel.player2}]`);
  }

  /** M3: extract revert error name from viem's structured error hierarchy. */
  private extractRevertErrorName(err: unknown): string | null {
    if (!(err instanceof BaseError)) return null;
    const revertError = err.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revertError instanceof ContractFunctionRevertedError) {
      return revertError.data?.errorName ?? null;
    }
    return null;
  }

  /** Cat-B.3: cryptographic random float using getRandomValues (NOT Math.random). */
  private cryptoRandomFloat(): number {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return (arr[0] ?? 0) / 0x100000000;
  }
}
