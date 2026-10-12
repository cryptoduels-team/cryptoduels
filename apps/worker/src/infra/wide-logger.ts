/**
 * Wide event logger — canonical log lines.
 *
 * Instead of 3-5 narrow log lines per operation, emit ONE line with ALL fields.
 * This is the "wide event" / "canonical log line" pattern used by Stripe, Honeycomb,
 * and Google SRE for powerful debugging and analytics.
 *
 * Each wide event represents a complete unit of work:
 * - A duel resolved (both players, amounts, seed, duration, game type)
 * - A matchmaking pair (both players, wait times, tier, game type)
 * - An operator transaction (nonce, gas, hash, duration, success/fail)
 *
 * Wide events are queryable: `jq 'select(.action == "duel:resolved")' worker.log`
 *
 * @see https://www.honeycomb.io/blog/how-are-structured-logs-different-from-events
 */
import type { GameType } from '@cryptoduels/shared/types/duel';
import { logger } from '../logger.js';

// ── Wide Event Types ──────────────────────────────────────────────────

export interface DuelResolvedEvent {
  readonly duelId: string;
  readonly winner: `0x${string}`;
  readonly loser: `0x${string}`;
  readonly gameType: GameType;
  readonly tierId: number;
  readonly entryAmount: string; // BigInt as string for JSON safety
  readonly prize: string;
  readonly seed: string;
  readonly durationMs: number;
  readonly txHash: string;
}

export interface MatchCreatedEvent {
  readonly player1: `0x${string}`;
  readonly player2: `0x${string}`;
  readonly tierId: number;
  readonly gameType: GameType;
  readonly player1WaitMs: number;
  readonly player2WaitMs: number;
  readonly queueDepthBefore: number;
  readonly queueDepthAfter: number;
}

export interface OperatorTxEvent {
  readonly txId: string;
  readonly action:
    | 'createDuel'
    | 'cancelDuel'
    | 'emergencyCancel'
    | 'fulfillVrf'
    | 'resolveFallback'
    | 'resolveSkillDuel'
    | 'requestDrawSeed'
    | 'resolveDrawSeed'
    | 'announceFallback'
    | 'executeFallback';
  readonly nonce: number;
  readonly hash?: string;
  readonly durationMs: number;
  readonly success: boolean;
  readonly error?: string;
  readonly gasEstimate?: string;
}

export interface RpcCallEvent {
  readonly method: string;
  readonly durationMs: number;
  readonly success: boolean;
  readonly error?: string;
  readonly retries: number;
  readonly circuitState: string;
}

export interface BalanceChangeEvent {
  readonly address: `0x${string}`;
  readonly type: 'deposit' | 'withdrawal';
  readonly amount: string;
  readonly txHash: string;
}

// ── Wide Logger ───────────────────────────────────────────────────────

/** Cast a typed event to the logger's Record format */
function asDetails<T extends object>(event: T): Record<string, unknown> {
  return event as unknown as Record<string, unknown>;
}

export const wideLogger = {
  /** Log a complete duel resolution as one canonical line */
  duelResolved(event: DuelResolvedEvent): void {
    logger.info('wide:duel:resolved', asDetails(event));
  },

  /** Log a matchmaking pair as one canonical line */
  matchCreated(event: MatchCreatedEvent): void {
    logger.info('wide:match:created', asDetails(event));
  },

  /** Log an operator transaction lifecycle as one canonical line */
  operatorTx(event: OperatorTxEvent): void {
    const level = event.success ? 'info' : 'error';
    logger[level]('wide:operator:tx', asDetails(event));
  },

  /** Log an RPC call with resilience metrics as one canonical line */
  rpcCall(event: RpcCallEvent): void {
    const level = event.success ? 'debug' : 'warn';
    logger[level]('wide:rpc:call', asDetails(event));
  },

  /** Log a balance change (deposit/withdrawal) as one canonical line */
  balanceChanged(event: BalanceChangeEvent): void {
    logger.info('wide:balance:changed', asDetails(event));
  },
} as const;
