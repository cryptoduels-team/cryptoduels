/**
 * PongResolver — bridges PongGameEnded events to on-chain settlement (T17 / @security funds path).
 *
 * Winner path: calls `resolveSkillDuel(duelId, winnerIndex, replayHash)` directly.
 * Draw path (sudden_death with no winner): delegates to DrawSeedService which
 *   - Persists the pending replayHash
 *   - Requests a VRF seed via `requestDrawSeed(duelId, fee)`
 *   - Resolves on `DuelSeedStored` event via `resolveDrawSeed`
 *
 * The previous local-random tiebreak (crypto.getRandomValues) has been
 * removed — paid outcomes never come from a generator the operator runs.
 */

import { BaseError, ContractFunctionRevertedError, getAddress, keccak256, toBytes } from 'viem';
import type { DrawSeedService } from '../../chess/resolver.js';
import { withAbortTimeout } from '../../concurrency/abort-signal-timeout.js';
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
  private seedStoredUnsub: (() => void) | null = null;
  private aborter: AbortController = new AbortController();
  private readonly inflight: Set<Promise<void>> = new Set();

  constructor(
    private readonly duelCreator: DuelCreator,
    private readonly duelState: DuelStateManager,
    private readonly drawSeedService: DrawSeedService,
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
    this.seedStoredUnsub = bus.on('DuelSeedStored', (payload) => {
      void this.handleSeedStored(payload);
    });
    logger.info('pong:resolver_started', { action: 'pong_resolver_start' });
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.seedStoredUnsub?.();
    this.seedStoredUnsub = null;
    this.aborter.abort();
    this.aborter = new AbortController();
    logger.info('pong:resolver_stopped', { action: 'pong_resolver_stop' });
  }

  async drain(timeoutMs = 5000): Promise<void> {
    // Use withAbortTimeout for clean cancellation of the inflight settlement.
    const operation = this._promiseAllSettled(this.inflight, timeoutMs);
    try {
      await withAbortTimeout(operation, timeoutMs);
    } catch (err) {
      logger.warn('pong:resolver:drain_timeout', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private _promiseAllSettled(promises: Set<Promise<unknown>>, timeoutMs: number): Promise<void> {
    return new Promise((resolve) => {
      if (promises.size === 0) {
        resolve();
        return;
      }
      const timer = setTimeout(() => resolve(), timeoutMs);
      let remaining = promises.size;
      const settle = () => {
        if (--remaining === 0) {
          clearTimeout(timer);
          resolve();
        }
      };
      for (const p of promises) {
        p.then(settle, settle);
      }
    });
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

  /** Handle a DuelSeedStored event: resolve the draw with the persisted replayHash. */
  async handleSeedStored(payload: { duelId: bigint; seed: bigint }): Promise<void> {
    const duelIdStr = payload.duelId.toString();
    const pending = await this.duelState.getPendingDrawSeed(duelIdStr);
    if (!pending) {
      logger.warn('pong:draw-seed:no_pending_record', {
        duelId: duelIdStr,
        note: 'DuelSeedStored arrived but no pending record — already resolved or expired',
      });
      return;
    }

    await this.drawSeedService.resolveDrawSeed(payload.duelId, pending.replayHash);
  }

  /**
   * Funds path. Guards: (1) idempotency — skip if duelState.status !== ACTIVE;
   * (2) sudden-death tiebreak — route through VRF draw-seed service (no local rng);
   * (3) terminal reverts — NotSkillGame/DuelNotActive stop retries immediately;
   * (4) exhaustion — FATAL log with p1/p2/replayHash for manual recovery;
   * (5) abort — stop() cancels in-flight retries cleanly.
   */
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

    // H3: hoist winnerIndex computation BEFORE retry loop — invariant violation is
    // not transient; re-computing inside the loop would waste retries on a FATAL condition.
    let winnerIndex: 1 | 2 | null = null;

    if (result.reason === 'sudden_death' && result.winner === null) {
      // ── DRAW PATH: route through VRF draw-seed service ──
      await this.drawSeedService.requestDrawSeed(result.duelId, replayHash);
      return;
    }

    if (result.winner !== null) {
      try {
        winnerIndex = this.getWinnerIndex(result.duelId, result.winner);
      } catch (err) {
        logger.error('pong:resolver:winner_index_mismatch', {
          duelId: duelIdStr,
          winner: result.winner,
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
          // No winner on-chain — route through VRF draw-seed service.
          // Product rule: a started duel always produces a winner, never a refund.
          // The on-chain `resolveSkillDraw` uses the VRF seed to decide a winner
          // deterministically (see `resolveDrawSeed` → `resolveSkillDraw`).
          await this.drawSeedService.requestDrawSeed(result.duelId, replayHash);
          return;
        }

        logger.info('pong:resolving_winner', {
          action: 'pong_resolve_winner',
          duelId: duelIdStr,
          winner: result.winner,
          winnerIndex,
          reason: result.reason,
          attempt,
        });
        await this.duelCreator.resolveSkillDuel(result.duelId, winnerIndex, replayHash);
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
          const baseDelay = RETRY_BASE_MS * 2 ** (attempt - 1);
          // Deterministic jitter using a counter — NOT crypto.getRandomValues
          const jitter = baseDelay * 0.2 * ((attempt % 5) * 0.4 - 0.2);
          const delay = Math.max(0, Math.round(baseDelay + jitter));

          try {
            await this._sleep(delay, this.aborter.signal);
          } catch {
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
  computeReplayHash(
    replayLog: import('@cryptoduels/shared/src/games/pong/types.js').PongReplayEntry[],
  ): `0x${string}` {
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
    throw new Error(
      `pong:resolver:winner_not_in_duel:${winner} not in [${duel.player1}, ${duel.player2}]`,
    );
  }

  /** M3: extract revert error name from viem's structured error hierarchy. */
  private extractRevertErrorName(err: unknown): string | null {
    if (!(err instanceof BaseError)) return null;
    const revertError = err.walk(
      (e): e is ContractFunctionRevertedError => e instanceof ContractFunctionRevertedError,
    );
    if (revertError) {
      return (revertError as unknown as { data?: { errorName?: string } }).data?.errorName ?? null;
    }
    return null;
  }

  private _sleep(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(new DOMException('AbortError', 'AbortError'));
        return;
      }
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      const onAbort = () => {
        clearTimeout(timer);
        reject(new DOMException('AbortError', 'AbortError'));
      };
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }
}
