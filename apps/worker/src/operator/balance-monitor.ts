/**
 * Operator Balance Monitor — periodic RON balance check for the operator wallet.
 *
 * Polls getBalance() every 60s and evaluates against 4 tiers:
 *   HEALTHY  (>= 5 RON)  — normal operation
 *   WARNING  (< 5 RON)   — log warning, no action
 *   CRITICAL (< 1 RON)   — log error
 *   EMERGENCY(< 0.1 RON) — fires callback so caller can pause matchmaking
 *   UNKNOWN  (no successful check yet) — blind, never read as healthy
 *
 * Debounces transitions: only acts after 2 consecutive checks in the same tier.
 * Uses committedTier (what we acted on) vs observed tier (what RPC returned)
 * to implement debounce without losing the transition edge.
 */

import type { BalanceStatus, BalanceTier } from '@cryptoduels/shared/types/watchdog';
import { Cause, Duration, Effect } from 'effect';
import { type PublicClient, parseEther } from 'viem';
import { logger } from '../logger.js';
import {
  BREAK_GLASS_LOST_ACTION,
  BREAK_GLASS_MIN_WEI,
  breakGlassAssured,
} from './break-glass-gate.js';
import {
  buildOperatorRetrySchedule,
  DEFAULT_OPERATOR_RETRY_MAX,
} from './effect-operator-resilience.js';
import { redactRpcUrl } from './redact-rpc.js';

// Retry budget: 3 total attempts (1 initial + 2 retries)
const BALANCE_RETRY_MAX = DEFAULT_OPERATOR_RETRY_MAX - 1;

const HEALTHY_THRESHOLD = parseEther('5');
const CRITICAL_THRESHOLD = parseEther('1');
// The break-glass floor IS the EMERGENCY tier boundary: one constant, one
// definition (break-glass-gate.ts). Two independent 0.1 RON literals with
// no link drift apart the first time somebody calibrates either (R1.10).
const EMERGENCY_THRESHOLD = BREAK_GLASS_MIN_WEI;

const POLL_INTERVAL_MS = 60_000;
const DEBOUNCE_COUNT = 2;

/**
 * What one VRF fulfilment actually costs the operator, measured on Saigon over
 * four real fulfilments on 2026-11-16 (median 0.002226 RON). See
 * `docs/runbooks/vrf-fee-calibration.md`.
 *
 * This is the unit that makes the balance meaningful: an absolute RON threshold
 * goes stale the moment gas moves, while "how many duels can I still serve"
 * self-corrects when this constant is re-measured. Re-measure it after any
 * upgrade that changes the fulfilment path.
 */
const MEASURED_FULFILMENT_COST_WEI = parseEther('0.002226');

/**
 * How many fulfilments the balance still pays for.
 *
 * Pure so the alert payload and its test share one definition. A zero or
 * negative cost would divide by zero, so it degrades to 0 — the caller is
 * already in trouble if the constant is wrong, and throwing from a periodic
 * balance check would kill the monitor instead of reporting.
 */
export function servableDuels(
  balanceWei: bigint,
  costWei: bigint = MEASURED_FULFILMENT_COST_WEI,
): number {
  if (costWei <= 0n || balanceWei <= 0n) return 0;
  return Number(balanceWei / costWei);
}

export type BalanceTierChangeCallback = (newTier: BalanceTier, previousTier: BalanceTier) => void;

export class OperatorBalanceMonitor {
  private timer: ReturnType<typeof setInterval> | null = null;

  /** The tier we last committed to (acted on). */
  private committedTier: BalanceTier | null = null;
  /** The most recently observed tier from RPC. */
  private lastObservedTier: BalanceTier | null = null;
  /** Consecutive checks that saw `lastObservedTier`. */
  private consecutiveAgree = 0;
  /** Break-glass crossing latch: null until the first real check lands NUL —
   * it avoids a false 'lost' alert on boot with a dry wallet. */
  private breakGlassWasAssured: boolean | null = null;

  constructor(
    private readonly publicClient: PublicClient,
    private readonly operatorAddress: `0x${string}`,
    private readonly onTierChange: BalanceTierChangeCallback,
  ) {}

  /** Start periodic polling. Runs an immediate check first. */
  start(): void {
    if (this.timer) return;
    // Fail-loud must not crash the worker: an escaped rejection (invariant
    // break, callback throw) is logged as a wide event before rethrowing —
    // the node-level unhandled-rejection default would kill WS + matchmaking
    // with only the CLI stack trace to show for it.
    void this.check().catch((err: unknown) => {
      logger.error('balance:check_crashed', {
        error: err instanceof Error ? err.message : String(err),
        operator: this.operatorAddress,
      });
    });
    this.timer = setInterval(() => void this.check(), POLL_INTERVAL_MS);
    this.timer.unref();
    logger.info('balance:monitor_started', {
      operatorAddress: this.operatorAddress,
      pollIntervalMs: POLL_INTERVAL_MS,
    });
  }

  /** Stop periodic polling. Idempotent. */
  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** The committed tier (last acted on). Null before first check. */
  getCommittedTier(): BalanceTier | null {
    return this.committedTier;
  }

  /** Evaluate a raw wei balance against thresholds. */
  static evaluateTier(balanceWei: bigint): BalanceTier {
    if (balanceWei >= HEALTHY_THRESHOLD) return 'HEALTHY';
    if (balanceWei >= CRITICAL_THRESHOLD) return 'WARNING';
    if (balanceWei >= EMERGENCY_THRESHOLD) return 'CRITICAL';
    return 'EMERGENCY';
  }

  /** Perform a single balance check. Public for testing. */
  async check(): Promise<BalanceStatus> {
    let operatorWei = 0n;
    try {
      const getBalanceEffect = Effect.tryPromise({
        try: () => this.publicClient.getBalance({ address: this.operatorAddress }),
        catch: (e) => e,
      });

      const piped = getBalanceEffect.pipe(
        Effect.tapError((err) =>
          Effect.sync(() => {
            // Stryker disable next-line CallExpression equivalent: logging-only — no behavioral change
            logger.error('balance:rpc_retry', {
              error: redactRpcUrl(String(err)),
              operator: this.operatorAddress,
            });
          }),
        ),
        Effect.retry(buildOperatorRetrySchedule(BALANCE_RETRY_MAX, 500, 5_000)),
        Effect.timeout(Duration.millis(5_000)),
      );

      const result = await Effect.runPromiseExit(piped);
      if (result._tag === 'Failure') {
        throw Cause.squash(result.cause);
      }
      operatorWei = result.value;
    } catch (err) {
      // Stryker disable next-line CallExpression equivalent: logging-only — no behavioral change
      logger.error('balance:check_failed', {
        error: redactRpcUrl(err instanceof Error ? err.message : String(err)),
        operator: this.operatorAddress,
      });
      // On RPC failure, return last known state without changing anything.
      // No committed tier yet → UNKNOWN: "cannot see" is not "all good" —
      // mirroring the blind-monitor default to HEALTHY reported blind wallets
      // as healthy (R1.11).
      return {
        tier: this.committedTier ?? 'UNKNOWN',
        operatorRon: 0n,
        vaultRon: 0n,
        vrfReserveNeeded: 0n,
        matchmakingPaused: this.committedTier === 'EMERGENCY',
        checkedAt: Date.now(),
      };
    }

    const newTier = OperatorBalanceMonitor.evaluateTier(operatorWei);
    const prevCommitted = this.committedTier;

    // Track how many consecutive checks agree on the same observed tier
    if (newTier === this.lastObservedTier) {
      this.consecutiveAgree++;
    } else {
      this.consecutiveAgree = 1;
      this.lastObservedTier = newTier;
    }

    // First check: set committed tier silently with no callback
    if (prevCommitted === null) {
      this.committedTier = newTier;
      this.lastObservedTier = newTier;
      this.consecutiveAgree = 1;
      // Stryker disable next-line CallExpression equivalent: logging-only — no behavioral change
      logger.info('balance:initial_tier', {
        tier: newTier,
        duelsServable: servableDuels(operatorWei),
      });
      // Break-glass latch: seed on the first REAL check without alerting (see
      // the full rationale in the crossing block below).
      this.breakGlassWasAssured = breakGlassAssured(operatorWei);
      return {
        tier: newTier,
        operatorRon: operatorWei,
        vaultRon: 0n,
        vrfReserveNeeded: 0n,
        matchmakingPaused: false,
        checkedAt: Date.now(),
      };
    }

    // Debounced transition: commit only when the new tier is stable AND differs
    if (this.consecutiveAgree >= DEBOUNCE_COUNT && prevCommitted !== newTier) {
      this.committedTier = newTier;
      this.consecutiveAgree = 0;
      // Stryker disable next-line CallExpression equivalent: logging-only — no behavioral change
      logger.info('balance:tier_change', {
        from: prevCommitted,
        to: newTier,
        duelsServable: servableDuels(operatorWei),
      });
      this.onTierChange(newTier, prevCommitted);
    }

    // Per-tier logging
    if (newTier === 'EMERGENCY') {
      logger.warn('balance:emergency', {
        balanceWei: operatorWei.toString(),
        duelsServable: servableDuels(operatorWei),
      });
    } else if (newTier === 'CRITICAL') {
      logger.error('balance:critical', {
        balanceWei: operatorWei.toString(),
        duelsServable: servableDuels(operatorWei),
      });
    } else if (newTier === 'WARNING') {
      logger.warn('balance:warning', {
        balanceWei: operatorWei.toString(),
        duelsServable: servableDuels(operatorWei),
      });
    }

    // Break-glass floor (B7): same floor as the EMERGENCY tier boundary
    // (BREAK_GLASS_MIN_WEI — one definition), but a separate crossing latch
    // that emits once per transition (either direction), not
    // per poll, so the Axiom alert fires once per crossing and not once per
    // minute. Lost = the operator can no longer be trusted with
    // emergencyCancel; regained = the operator is fit again.
    const assured = breakGlassAssured(operatorWei);
    if (this.breakGlassWasAssured !== null && assured !== this.breakGlassWasAssured) {
      if (assured) {
        logger.info('balance:break_glass_regained', {
          balanceWei: operatorWei.toString(),
        });
      } else {
        logger.warn(BREAK_GLASS_LOST_ACTION, {
          balanceWei: operatorWei.toString(),
          note: 'emergencyCancel capacity NO LONGER assured — break-glass needs a top-up',
        });
      }
    }
    this.breakGlassWasAssured = assured;

    // committedTier is non-null here by flow: the first-check path above
    // returned early and the catch path exits before this point. A null here
    // would be an internal invariant break — fail loud, never read as healthy
    // (R1.11 posture).
    const tier = this.committedTier;
    if (tier === null)
      throw new Error('balance-monitor invariant: committedTier null on success path');
    return {
      tier,
      operatorRon: operatorWei,
      vaultRon: 0n,
      vrfReserveNeeded: 0n,
      matchmakingPaused: tier === 'EMERGENCY',
      checkedAt: Date.now(),
    };
  }
}
