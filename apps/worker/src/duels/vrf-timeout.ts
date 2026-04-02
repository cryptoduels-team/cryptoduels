/**
 * VRF Timeout Monitor — detects and handles duels stuck waiting for VRF callback.
 *
 * Runs a periodic check against in-memory active duels. For duels older than
 * VRF_TIMEOUT_MS, verifies on-chain status and takes appropriate action:
 * - Already resolved/cancelled on-chain → sync in-memory state (self-healing)
 * - Still ACTIVE on-chain → mark cancelled in-memory, notify players
 *
 * Path A+ implementation: does NOT cancel on-chain (operator lacks permission).
 * Players must cancel on-chain themselves via the frontend.
 */

import type { PublicClient } from 'viem';
import crypto from 'node:crypto';
import { logger } from '../logger.js';
import { DuelStateManager } from './state.js';
import type { IMatchmakingQueue, ISessionManager } from '../infra/interfaces.js';
import type { TypedEventBus } from '../infra/event-bus.js';
import { vaultAbi } from '../operator/abi.js';
import type { Config } from '../config.js';
import { DuelStatus as ON_CHAIN_STATUS } from '@cryptoduels/shared/src/types/duel.js';

interface VrfTimeoutMonitorDeps {
  readonly duelState: DuelStateManager;
  readonly matchmaking: IMatchmakingQueue;
  readonly publicClient: PublicClient;
  readonly sessions: ISessionManager;
  readonly bus: TypedEventBus;
  readonly config: Pick<Config, 'vrfTimeoutMs' | 'vrfCheckIntervalMs' | 'vaultAddress'>;
}

export class VrfTimeoutMonitor {
  private timer: ReturnType<typeof setInterval> | null = null;
  private checking = false;
  private abortController: AbortController | null = null;
  private readonly deps: VrfTimeoutMonitorDeps;

  constructor(deps: VrfTimeoutMonitorDeps) {
    this.deps = deps;
  }

  /** Start the periodic check. Call after event listener is ready. */
  start(): void {
    if (this.timer) return; // idempotent
    this.abortController = new AbortController();
    this.timer = setInterval(
      () => void this.check(),
      this.deps.config.vrfCheckIntervalMs,
    );
    this.timer.unref(); // don't prevent process exit
    logger.info('vrf_timeout:monitor_started', {
      timeoutMs: this.deps.config.vrfTimeoutMs,
      intervalMs: this.deps.config.vrfCheckIntervalMs,
    });
  }

  /** Stop the periodic check. Call during graceful shutdown. */
  stop(): void {
    this.abortController?.abort();
    this.abortController = null;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      logger.info('vrf_timeout:monitor_stopped');
    }
  }

  /** Single check cycle — public for testing. */
  async check(): Promise<void> {
    if (this.checking) return;
    this.checking = true;
    try {
      await this.checkInternal();
    } finally {
      this.checking = false;
    }
  }

  private async checkInternal(): Promise<void> {
    const activeDuels = this.deps.duelState.getActiveDuels();
    if (activeDuels.length === 0) return;

    const now = Date.now();
    const threshold = this.deps.config.vrfTimeoutMs;
    const staleDuels = activeDuels.filter((d) => now - d.createdAt >= threshold);

    if (staleDuels.length === 0) return;

    logger.debug('vrf_timeout:check_start', {
      activeDuelCount: activeDuels.length,
      staleCandidates: staleDuels.length,
    });

    let staleFound = 0;
    let errors = 0;

    for (const duel of staleDuels) {
      if (this.abortController?.signal.aborted) break;

      const duelId = duel.duelId.toString();
      const ageMs = now - duel.createdAt;

      try {
        // Read on-chain status
        const onChainDuel = await this.deps.publicClient.readContract({
          address: this.deps.config.vaultAddress as `0x${string}`,
          abi: vaultAbi,
          functionName: 'duels',
          args: [duel.duelId],
        });

        const onChainStatus = Number((onChainDuel as readonly unknown[])[4]);

        if (onChainStatus === ON_CHAIN_STATUS.RESOLVED) {
          // Self-healing: event was missed
          const onChainSeed = BigInt((onChainDuel as readonly unknown[])[6] as bigint);
          logger.warn('vrf_timeout:self_heal_resolved', {
            duelId,
            seed: onChainSeed.toString(),
            note: 'Winner not available from on-chain tuple read — using placeholder. Reconciliation at next startup will correct.',
          });
          this.deps.duelState.resolveDuel(
            duelId,
            '0x0000000000000000000000000000000000000000' as `0x${string}`,
            onChainSeed,
          );

          try {
            await this.clearMatchmaking(duel.player1, duel.player2);
          } catch (mmErr) {
            logger.error('vrf_timeout:clear_matchmaking_failed', { duelId, error: mmErr instanceof Error ? mmErr.message : String(mmErr) });
          }

          this.deps.bus.emit('VrfTimeout', {
            duelId,
            player1: duel.player1,
            player2: duel.player2,
            createdAt: duel.createdAt,
            ageMs,
            onChainStatus: 'RESOLVED',
          });

          staleFound++;
        } else if (onChainStatus === ON_CHAIN_STATUS.CANCELLED) {
          // Self-healing: event was missed
          logger.info('vrf_timeout:already_cancelled', { duelId });
          this.deps.duelState.cancelDuel(duelId);

          try {
            await this.clearMatchmaking(duel.player1, duel.player2);
          } catch (mmErr) {
            logger.error('vrf_timeout:clear_matchmaking_failed', { duelId, error: mmErr instanceof Error ? mmErr.message : String(mmErr) });
          }

          this.deps.bus.emit('VrfTimeout', {
            duelId,
            player1: duel.player1,
            player2: duel.player2,
            createdAt: duel.createdAt,
            ageMs,
            onChainStatus: 'CANCELLED',
          });

          staleFound++;
        } else if (onChainStatus === ON_CHAIN_STATUS.ACTIVE) {
          // On-chain still ACTIVE — VRF truly stuck

          // RACE CONDITION NOTE: VRF callback may arrive between our on-chain read
          // and this cancellation. If it does, the EventProcessor will see the duel
          // as CANCELLED and log a warning. The on-chain state is authoritative —
          // the next reconciliation at startup will fix any in-memory desync.
          // This is acceptable because: (1) the race window is <1s, (2) the 5-minute
          // timeout means VRF is genuinely stuck 99.99% of the time.

          logger.warn('vrf_timeout:stale_detected', {
            duelId,
            player1: duel.player1,
            player2: duel.player2,
            ageMs,
            createdAt: duel.createdAt,
          });

          // Cancel in-memory
          this.deps.duelState.cancelDuel(duelId);

          try {
            await this.clearMatchmaking(duel.player1, duel.player2);
          } catch (mmErr) {
            logger.error('vrf_timeout:clear_matchmaking_failed', { duelId, error: mmErr instanceof Error ? mmErr.message : String(mmErr) });
          }

          // Clear VRF tracking
          const vrfRequests = this.deps.duelState.getVrfRequestsForDuel(duelId);
          for (const reqId of vrfRequests) {
            this.deps.duelState.clearVrfRequest(reqId);
          }

          // Notify players individually to track delivery
          const correlationId = crypto.randomUUID();
          const message = {
            type: 'duel:vrf_timeout' as const,
            correlationId,
            payload: {
              duelId,
              reason: 'vrf_timeout',
              action: 'cancel_required',
              message:
                'VRF did not respond. Please cancel the duel to recover your funds.',
            },
          };
          const p1Delivered = this.deps.sessions.notifyPlayer(duel.player1, message);
          const p2Delivered = this.deps.sessions.notifyPlayer(duel.player2, message);
          if (!p1Delivered || !p2Delivered) {
            logger.warn('vrf_timeout:notification_undelivered', {
              duelId,
              player1Delivered: p1Delivered,
              player2Delivered: p2Delivered,
            });
          }

          // Emit domain event
          this.deps.bus.emit('VrfTimeout', {
            duelId,
            player1: duel.player1,
            player2: duel.player2,
            createdAt: duel.createdAt,
            ageMs,
            onChainStatus: 'ACTIVE',
          });

          staleFound++;
        } else if (onChainStatus === ON_CHAIN_STATUS.PENDING) {
          // PENDING status — duel slot not initialized on-chain, skip
          logger.error('vrf_timeout:unexpected_status_pending', { duelId, rawStatus: onChainStatus });
          continue;
        } else {
          // Unknown status — do NOT cancel, log error and skip
          logger.error('vrf_timeout:unexpected_status', { duelId, rawStatus: onChainStatus });
          continue;
        }
      } catch (err) {
        errors++;
        logger.error('vrf_timeout:rpc_error', {
          duelId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    logger.debug('vrf_timeout:check_complete', {
      checked: staleDuels.length,
      staleFound,
      errors,
    });
  }

  private async clearMatchmaking(
    player1: `0x${string}`,
    player2: `0x${string}`,
  ): Promise<void> {
    const results = await Promise.allSettled([
      this.deps.matchmaking.clearDuel(player1),
      this.deps.matchmaking.clearDuel(player2),
    ]);
    for (const r of results) {
      if (r.status === 'rejected') {
        logger.error('vrf_timeout:clear_duel_failed', {
          error: r.reason instanceof Error ? r.reason.message : String(r.reason),
        });
      }
    }
  }
}
