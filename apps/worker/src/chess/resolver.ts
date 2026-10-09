/**
 * Chess game resolver — bridges domain events to on-chain settlement.
 *
 * Winner path: emits `resolveSkillDuel(duelId, winnerIndex, replayHash)` directly.
 * Draw path: delegates to `drawSeedService` which handles:
 *   1. Persist pending replayHash in DuelStateManager
 *   2. Request VRF seed via `requestDrawSeed(duelId, fee)`
 *   3. On `DuelSeedStored` event: resolve via `resolveDrawSeed(duelId, replayHash)`
 *
 * Recovery: the composition root calls `recover(bus)` which scans for ACTIVE
 *     duels with pending draw-seed records and resumes the flow.
 */

import { keccak256, toBytes } from 'viem';
import type { DuelCreator } from '../duels/creator.js';
import type { DuelStateManager } from '../duels/state.js';
import type { TypedEventBus } from '../infra/event-bus.js';
import { logger } from '../logger.js';
import type { ChessGameResult } from './types.js';

/** Service for draw-seed VRF resolution. */
export interface DrawSeedService {
  /** Request a VRF seed for a drawn duel. Persists pending record. */
  requestDrawSeed(duelId: bigint, replayHash: `0x${string}`): Promise<void>;
  /** Resolve a draw after DuelSeedStored event. */
  resolveDrawSeed(duelId: bigint, replayHash: `0x${string}`): Promise<void>;
  /** Resume a pending draw-seed record (called on worker startup). */
  resumePendingDraw(duelIdStr: string): Promise<void>;
}

export class ChessResolver {
  private unsubscribe: (() => void) | null = null;
  private seedStoredUnsub: (() => void) | null = null;
  private aborter: AbortController = new AbortController();
  private readonly inflight: Set<Promise<void>> = new Set();

  constructor(
    private readonly duelCreator: DuelCreator,
    private readonly duelState: DuelStateManager,
    private readonly drawSeedService: DrawSeedService,
  ) {}

  // ── Lifecycle ──────────────────────────────────────────────────────

  /** Subscribe to ChessGameEnded + DuelSeedStored events on the bus. */
  start(bus: TypedEventBus): void {
    this.unsubscribe = bus.on('ChessGameEnded', (payload) => {
      // payload has extra fields (whiteAddress, blackAddress, isBot) but the
      // resolve method only needs ChessGameResult — the cast is safe because
      // ChessGameEndPayload extends ChessGameResult.
      void this.resolve(payload as ChessGameResult);
    });
    this.seedStoredUnsub = bus.on('DuelSeedStored', (payload) => {
      void this.handleSeedStored(payload);
    });
    logger.info('chess:resolver_started', { action: 'chess_resolver_start' });
  }

  /** Unsubscribe from all events. */
  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.seedStoredUnsub?.();
    this.seedStoredUnsub = null;
    this.aborter.abort();
    this.aborter = new AbortController();
  }

  /** Wait for in-flight resolution promises to settle. */
  async drain(timeoutMs = 5000): Promise<void> {
    try {
      await this._promiseAllSettled(this.inflight, timeoutMs);
    } catch (err) {
      logger.warn('chess:resolver:drain_timeout', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // ── Public resolve ─────────────────────────────────────────────────

  async resolve(result: ChessGameResult): Promise<void> {
    const promise = this._resolve(result);
    this.inflight.add(promise);
    try {
      await promise;
    } finally {
      this.inflight.delete(promise);
    }
  }

  // ── Draw path ──────────────────────────────────────────────────────

  /** Handle a DuelSeedStored event: resolve the draw with the persisted replayHash. */
  async handleSeedStored(payload: { duelId: bigint; seed: bigint }): Promise<void> {
    const duelIdStr = payload.duelId.toString();
    const pending = await this.duelState.getPendingDrawSeed(duelIdStr);
    if (!pending) {
      logger.warn('chess:draw-seed:no_pending_record', {
        duelId: duelIdStr,
        note: 'DuelSeedStored arrived but no pending record — already resolved or expired',
      });
      return;
    }

    await this.drawSeedService.resolveDrawSeed(payload.duelId, pending.replayHash);
  }

  /**
   * Recovery: scan for ACTIVE duels with pending draw-seed records and resume.
   * Called once from the composition root after startup.
   */
  async recover(_bus: TypedEventBus): Promise<void> {
    this.aborter = new AbortController(); // fresh aborter for recovery
    let pendingCount = 0;
    for (const duel of this.duelState.getActiveDuels()) {
      const pending = await this.duelState.getPendingDrawSeed(duel.duelId.toString());
      if (!pending) continue;
      pendingCount++;
      await this.drawSeedService.resumePendingDraw(duel.duelId.toString());
    }

    if (pendingCount > 0) {
      logger.info('chess:draw-seed:recovery_completed', {
        pendingResolved: pendingCount,
      });
    }
  }

  // ── Internal resolve ───────────────────────────────────────────────

  private async _resolve(result: ChessGameResult): Promise<void> {
    const duelIdStr = result.duelId.toString();
    const duelId = result.duelId;

    // Guard: don't resolve already-settled duels (e.g., during event replay)
    const duel = this.duelState.getDuel(duelIdStr);
    if (duel && duel.status !== 'ACTIVE') {
      logger.info('chess:resolver:skip_non_active', {
        duelId: duelIdStr,
        status: duel.status,
      });
      return;
    }

    const replayHash = this.computeReplayHash(result.replayLog);

    if (result.winner === null) {
      // ── DRAW PATH: delegate to draw-seed service ──
      await this.drawSeedService.requestDrawSeed(duelId, replayHash);
      return;
    }

    // ── WINNER PATH: resolve directly ──
    let winnerIndex: 1 | 2;
    try {
      winnerIndex = this.getWinnerIndex(duelId, result.winner);
    } catch (err) {
      logger.error('chess:resolver:winner_index_mismatch', {
        duelId: duelIdStr,
        winner: result.winner,
        error: err instanceof Error ? err.message : String(err),
        severity: 'FATAL',
      });
      return; // No retry — invariant violation.
    }

    const maxRetries = 3;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        if (this.aborter.signal.aborted) {
          logger.info('chess:resolver:aborted', { duelId: duelIdStr, attempt });
          return;
        }

        await this.duelCreator.resolveSkillDuel(duelId, winnerIndex, replayHash);

        logger.info('chess:resolved_on_chain', {
          duelId: duelIdStr,
          winner: result.winner,
          winnerIndex,
          attempt,
        });
        return; // Success
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        logger.error('chess:resolution_failed', {
          duelId: duelIdStr,
          attempt,
          maxRetries,
          error: msg,
        });

        if (attempt < maxRetries) {
          const delay = 1000 * 2 ** (attempt - 1);
          await this._sleep(delay, this.aborter.signal);
        }
      }
    }

    logger.error('chess:resolution_exhausted', {
      action: 'skill_resolution_failed',
      duelId: duelIdStr,
      winner: result.winner,
      reason: result.reason,
      severity: 'FATAL',
    });
  }

  // ── Helpers ────────────────────────────────────────────────────────

  private getWinnerIndex(duelId: bigint, winner: `0x${string}`): 1 | 2 {
    const duel = this.duelState.getDuel(duelId.toString());
    if (!duel) {
      throw new Error(`chess:resolver:duel_not_found:${duelId}`);
    }
    if (duel.player1 === winner) return 1;
    if (duel.player2 === winner) return 2;

    throw new Error(
      `chess:resolver:winner_not_in_duel:${winner} not in [${duel.player1}, ${duel.player2}]`,
    );
  }

  private computeReplayHash(replayLog: ChessGameResult['replayLog']): `0x${string}` {
    const serialized = JSON.stringify(replayLog);
    return keccak256(toBytes(serialized));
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
