/**
 * WS-facing settlement consensus controller (T2 + T3 glue).
 *
 * odd/tasks/permissionless-settlement.md: the consensus layer that decides
 * WHAT gets attested. The WS command handlers (ws/commands/settle-*.ts) do
 * authorization-light work and delegate here; this module owns:
 *
 * - the duel guard (exists, ACTIVE, skill game, participant → slot),
 * - the optimistic-CAS loop over `ConsensusStore` (consensus.ts),
 * - the `settle:consensus` broadcast to both players (fire-and-forget, no
 *   correlationId — same pattern as duel:choice_made; the terminal on-chain
 *   truth arrives via the existing duel:resolved / duel:force_cancelled),
 * - the void path on disagreement: reuses the EXISTING worker-side cancel
 *   semantics (state CANCELLED + VRF tracking clear + matchmaking clear +
 *   duel:force_cancelled with reason `dispute` — additive wire token, the web
 *   game-reducer tolerates unknown tokens). No new on-chain state: the
 *   on-chain refund rides the existing ladder (participant cancelDuel = full
 *   refund, no fee; reaper/permissionless expiry backstop). ChainEsport
 *   dispute machine: disagreement ⇒ CANCELLED + refund, user-visible.
 * - the settlement trigger on agreement: fire-and-forget T3 submission
 *   (ADR-0033 drop ladder inside submission.ts — a failed submission never
 *   blocks the WS response; the on-chain event is the source of truth).
 *
 * @module settlement/controller
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import { SKILL_GAME_TYPES } from '@cryptoduels/shared/types/duel';
import type { ServerMessage } from '@cryptoduels/shared/types/message';
import { clearMatchmaking, clearVrfTracking } from '../duels/duel-reaper-ops.js';
import type { DuelStateManager, WorkerDuel } from '../duels/state.js';
import { WorkerDuelStatus } from '../duels/state.js';
import type { IMatchmakingQueue, ISessionManager } from '../infra/interfaces.js';
import type { logger } from '../logger.js';
import {
  applySettleReport,
  applySettleReset,
  type ConsensusRecord,
  type ConsensusSlot,
  type ConsensusStorePort,
  type SettleOutcome,
} from './consensus.js';
import type { SettleSubmissionOutcome } from './submission.js';

// ── Result shapes (the WS command maps these to sendError codes) ────────────

export type SettleReportErrorCode =
  | 'DUEL_NOT_FOUND'
  | 'SETTLE_NOT_SKILL_DUEL'
  | 'SETTLE_PROPOSAL_LOCKED'
  | 'SETTLE_CONSENSUS_FINAL'
  | 'INTERNAL_ERROR';

export type SettleReportResult =
  | { kind: 'proposed' }
  | { kind: 'agreed' }
  | { kind: 'voided' }
  | { kind: 'error'; code: SettleReportErrorCode };

export type SettleResetResult =
  | { kind: 'reset' }
  | {
      kind: 'error';
      code:
        | 'DUEL_NOT_FOUND'
        | 'SETTLE_NOT_SKILL_DUEL'
        | 'SETTLE_CONSENSUS_FINAL'
        | 'INTERNAL_ERROR';
    };

/** Bounded CAS retries — contention means the other player is reporting now. */
const MAX_CAS_ATTEMPTS = 3;

/** Narrow log surface — injectable for tests (house DI pattern). */
export type SettleLogger = Pick<typeof logger, 'info' | 'warn' | 'error' | 'debug'>;

export interface SettlementControllerDeps {
  readonly store: ConsensusStorePort;
  readonly duelState: DuelStateManager;
  readonly sessions: ISessionManager;
  readonly matchmaking: IMatchmakingQueue;
  /**
   * T3 submission seam: agreed consensus → on-chain settleSkillDuel (attested)
   * or operator resolveSkillDuel fallback. Never throws (ADR-0033 drop ladder
   * returns a `dropped` outcome instead).
   */
  readonly submit: (
    duel: WorkerDuel,
    winner: 1 | 2,
    replayHash: `0x${string}` | null,
  ) => Promise<SettleSubmissionOutcome>;
  readonly logger: SettleLogger;
}

type Guard =
  | { duel: WorkerDuel; slot: ConsensusSlot }
  | { error: 'DUEL_NOT_FOUND' | 'SETTLE_NOT_SKILL_DUEL' };

export class SettlementController {
  constructor(private readonly deps: SettlementControllerDeps) {}

  /**
   * Process one player's result report. Broadcasts the consensus state and
   * runs the side effects (settlement trigger / void path) exactly once —
   * the CAS guarantees a second concurrent report sees the terminal state.
   */
  async report(
    duelId: bigint,
    player: `0x${string}`,
    outcome: SettleOutcome,
    replayHash: string | null,
  ): Promise<SettleReportResult> {
    const guard = this.authorize(duelId, player);
    if ('error' in guard) return { kind: 'error', code: guard.error };
    const { duel, slot } = guard;
    const duelIdStr = duelId.toString();

    for (let attempt = 1; attempt <= MAX_CAS_ATTEMPTS; attempt++) {
      const current = await this.deps.store.load(duelId);
      const action = applySettleReport(current, {
        reporter: slot,
        outcome,
        replayHash,
        now: Date.now(),
      });

      if (action.kind === 'locked' || action.kind === 'final') {
        return {
          kind: 'error',
          code: action.kind === 'locked' ? 'SETTLE_PROPOSAL_LOCKED' : 'SETTLE_CONSENSUS_FINAL',
        };
      }

      const saved = await this.deps.store.save(duelId, current, action.record);
      if (!saved) {
        this.deps.logger.warn('settle:cas_conflict', {
          action: 'settle:cas_conflict',
          duelId: duelIdStr,
          attempt,
          note: 'Counterparty reported concurrently — re-reading.',
        });
        continue;
      }

      this.broadcast(duel, duelIdStr, action.record);
      this.deps.logger.info(`settle:consensus_${action.kind}`, {
        action: `settle:consensus_${action.kind}`,
        duelId: duelIdStr,
        reporter: slot,
        outcome,
        proposedBy: action.record.proposedBy,
        winner: action.record.winner,
      });

      if (action.kind === 'agreed') {
        // Fire-and-forget (house pattern, pong resolver): the submission has
        // its own drop ladder; the WS response must not block on a nonce slot.
        const winner = action.record.winner === 'p1' ? 1 : 2;
        // Server-authoritative replayHash fallback: the game resolver persists
        // its computed hash via setPendingDrawSeed before requesting the VRF
        // seed — an explicit report hash wins (explicit beats inferred), but a
        // report-less agreement still settles instead of dropping.
        let replayHash = action.record.replayHash as `0x${string}` | null;
        if (replayHash === null) {
          const pending = await this.deps.duelState.getPendingDrawSeed(duelIdStr);
          replayHash = pending?.replayHash ?? null;
        }
        void this.deps
          .submit(duel, winner, replayHash)
          .then((outcome) => {
            // Compensating clear (JD-K-001): only a submitted settle owns the
            // record from here — a dropped submission leaves it for the
            // on-chain ladder / other attesters. Best-effort: the manager
            // logs failures and the TTL is the backstop, so the clear itself
            // never needs its own error handling beyond a rejection guard.
            if (outcome.kind !== 'submitted') return;
            this.deps.duelState.clearPendingDrawSeed(duelIdStr).catch((err) => {
              this.deps.logger.warn('settle:draw_seed_clear_failed', {
                action: 'settle:draw_seed_clear_failed',
                duelId: duelIdStr,
                error: err instanceof Error ? err.message : String(err),
                note: 'Best-effort compensation clear — the pending record expires by TTL',
              });
            });
          })
          .catch((err) => {
            this.deps.logger.error('settle:submission_unhandled', {
              action: 'settle:submission_unhandled',
              duelId: duelIdStr,
              error: err instanceof Error ? err.message : String(err),
            });
          });
        return { kind: 'agreed' };
      }

      if (action.kind === 'disagreed') {
        await this.voidDuel(duel, duelIdStr);
        return { kind: 'voided' };
      }

      return { kind: 'proposed' };
    }

    this.deps.logger.error('settle:cas_exhausted', {
      action: 'settle:cas_exhausted',
      duelId: duelIdStr,
      attempts: MAX_CAS_ATTEMPTS,
      note: 'CAS retries exhausted — the client may retry the report.',
    });
    return { kind: 'error', code: 'INTERNAL_ERROR' };
  }

  /**
   * EWIO consensus reset: either player clears a stale proposal. Terminal
   * consensus (agreed/voided) is rejected — the on-chain ladder owns it.
   */
  async reset(duelId: bigint, player: `0x${string}`): Promise<SettleResetResult> {
    const guard = this.authorize(duelId, player);
    if ('error' in guard) return { kind: 'error', code: guard.error };

    for (let attempt = 1; attempt <= MAX_CAS_ATTEMPTS; attempt++) {
      const current = await this.deps.store.load(duelId);
      const action = applySettleReset(current, Date.now());
      if (action.kind === 'final') return { kind: 'error', code: 'SETTLE_CONSENSUS_FINAL' };

      const saved = await this.deps.store.save(duelId, current, null);
      if (!saved) continue;

      this.broadcastReset(guard.duel, duelId.toString());
      this.deps.logger.info('settle:consensus_reset', {
        action: 'settle:consensus_reset',
        duelId: duelId.toString(),
        cleared: action.kind === 'cleared',
        by: player,
      });
      return { kind: 'reset' };
    }

    this.deps.logger.error('settle:reset_cas_exhausted', {
      action: 'settle:reset_cas_exhausted',
      duelId: duelId.toString(),
      attempts: MAX_CAS_ATTEMPTS,
    });
    return { kind: 'error', code: 'INTERNAL_ERROR' };
  }

  // ── Void path (disagreement) ─────────────────────────────────────────────

  /**
   * Worker-level void — reuses the existing cancel semantics (the same four
   * steps the reaper's force-cancel performs: state CANCELLED, VRF tracking
   * clear, terminal notification, matchmaking clear). The on-chain refund is
   * NOT issued here: the operator is not a participant (cancelDuel reverts)
   * and emergencyCancel is time-gated, so the refund rides the existing
   * ladder — a participant's own `cancelDuel` (full refund, no fee, after
   * CANCEL_DELAY) or the reaper/permissionless expiry. No new on-chain state
   * (S3 boundary: ADR-0037 ladder untouched).
   */
  private async voidDuel(duel: WorkerDuel, duelIdStr: string): Promise<void> {
    this.deps.duelState.cancelDuel(duelIdStr);
    clearVrfTracking(this.deps.duelState, duelIdStr);
    this.notifyForceCancelled(duel, duelIdStr);
    await clearMatchmaking(this.deps.matchmaking, duel.player1, duel.player2, duelIdStr);
    this.deps.logger.info('settle:voided', {
      action: 'settle:voided',
      duelId: duelIdStr,
      player1: duel.player1,
      player2: duel.player2,
      entryAmount: duel.entryAmount.toString(),
      note:
        'Disagreement void — worker state CANCELLED; on-chain refund via the existing ' +
        'cancelDuel/expire ladder (full refund, no fee).',
    });
  }

  /**
   * Terminal notification reusing `duel:force_cancelled` with the additive
   * `dispute` reason token (the web's game-reducer tolerates unknown tokens
   * — falls back to 'emergency' until T4 lands the dispute UI).
   */
  private notifyForceCancelled(duel: WorkerDuel, duelIdStr: string): void {
    const message: ServerMessage = {
      type: 'duel:force_cancelled',
      payload: { duelId: duelIdStr, reason: 'dispute' },
    };
    const p1 = this.deps.sessions.notifyPlayer(duel.player1, message);
    const p2 = this.deps.sessions.notifyPlayer(duel.player2, message);
    if (!p1 || !p2) {
      this.deps.logger.warn('settle:void_notification_undelivered', {
        action: 'settle:void_notification_undelivered',
        duelId: duelIdStr,
        player1Delivered: p1,
        player2Delivered: p2,
      });
    }
  }

  // ── Broadcasts ───────────────────────────────────────────────────────────

  private broadcast(duel: WorkerDuel, duelIdStr: string, record: ConsensusRecord): void {
    const message: ServerMessage = {
      type: 'settle:consensus',
      payload: {
        duelId: duelIdStr,
        state: record.state,
        proposedBy: record.proposedBy,
        winner: record.winner,
      },
    };
    this.deps.sessions.notifyPlayers([duel.player1, duel.player2], message);
  }

  private broadcastReset(duel: WorkerDuel, duelIdStr: string): void {
    const message: ServerMessage = {
      type: 'settle:consensus',
      payload: { duelId: duelIdStr, state: 'reset' },
    };
    this.deps.sessions.notifyPlayers([duel.player1, duel.player2], message);
  }

  // ── Guard ────────────────────────────────────────────────────────────────

  /**
   * Authorization: the duel must exist, be ACTIVE, be a skill game (the
   * settlement consensus only applies to commit-reveal skill duels — VRF
   * instant games are auto-settled on-chain), and the caller must be a
   * participant. Non-participants get DUEL_NOT_FOUND (no existence leak —
   * house sanitization).
   */
  private authorize(duelId: bigint, player: `0x${string}`): Guard {
    const duel = this.deps.duelState.getDuel(duelId.toString());
    if (duel === undefined || duel.status !== WorkerDuelStatus.ACTIVE) {
      return { error: 'DUEL_NOT_FOUND' };
    }
    if (!isSkillGameType(duel.gameType)) {
      return { error: 'SETTLE_NOT_SKILL_DUEL' };
    }
    if (duel.player1 === player) return { duel, slot: 'p1' };
    if (duel.player2 === player) return { duel, slot: 'p2' };
    return { error: 'DUEL_NOT_FOUND' };
  }
}

function isSkillGameType(gameType: GameType): boolean {
  return (SKILL_GAME_TYPES as readonly number[]).includes(gameType);
}
