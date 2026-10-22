/**
 * Duel-intent state machine — pure transition function.
 *
 * States (6):
 *   idle → signing → pending → open → expired (terminal)
 *                 ↘   failed ↗
 *   open → cancelled (terminal)
 *
 * Transitions (triggered by hook lifecycle events):
 *   idle ──────> signing    — user clicked "Create duel intent"
 *   signing ───> pending    — tx submitted to mempool
 *   pending ───> open       — tx confirmed, intent recorded on-chain
 *   pending ───> failed     — tx reverted
 *   signing ───> failed     — wallet rejected / tx reverted before inclusion
 *   open ──────> expired    — block.timestamp >= intent.expiresAt
 *   open ──────> cancelled  — player called cancelDuelIntent
 *   failed ────> idle       — user retries
 *   expired ──> idle        — user retries (terminal, reset)
 *   cancelled > idle        — user retries (terminal, reset)
 *
 * BUSY_STEPS = signing | pending (during which the hook is mid-transaction)
 */

export type IntentStep =
  | 'idle'
  | 'signing'
  | 'pending'
  | 'open'
  | 'failed'
  | 'expired'
  | 'cancelled';

export const BUSY_STEPS = new Set<IntentStep>(['signing', 'pending']);

export const TERMINAL_STEPS: ReadonlySet<IntentStep> = new Set(['expired', 'cancelled']);

/**
 * Pure transition map. Given the current step and an internal event,
 * returns the next step (or the same step if the transition is invalid).
 *
 * This map is the single source of truth — the hook fires events and
 * the machine resolves state without any I/O or side effects.
 */
export function intentTransition(current: IntentStep, event: IntentEvent): IntentStep {
  switch (current) {
    case 'idle':
      switch (event) {
        case 'CREATE':
          return 'signing';
        case 'RESET':
          return 'idle';
        default:
          return current;
      }

    case 'signing':
      switch (event) {
        case 'TX_SUBMITTED':
          return 'pending';
        case 'TX_FAILED':
          return 'failed';
        default:
          return current;
      }

    case 'pending':
      switch (event) {
        case 'TX_CONFIRMED':
          return 'open';
        case 'TX_FAILED':
          return 'failed';
        case 'RESET':
          return 'idle';
        default:
          return current;
      }

    case 'open':
      switch (event) {
        case 'INTENT_EXPIRED':
          return 'expired';
        case 'INTENT_CANCELLED':
          return 'cancelled';
        case 'INTENT_FILLED':
          return 'idle'; // duel is created — flow complete
        default:
          return current;
      }

    case 'failed':
      switch (event) {
        case 'RESET':
          return 'idle';
        default:
          return current;
      }

    case 'expired':
      switch (event) {
        case 'RESET':
          return 'idle';
        default:
          return current;
      }

    case 'cancelled':
      switch (event) {
        case 'RESET':
          return 'idle';
        default:
          return current;
      }

    default:
      return current;
  }
}

// ── Event types ────────────────────────────────────────────────────────────

export type IntentEvent =
  | 'CREATE'
  | 'TX_SUBMITTED'
  | 'TX_CONFIRMED'
  | 'TX_FAILED'
  | 'INTENT_EXPIRED'
  | 'INTENT_CANCELLED'
  | 'INTENT_FILLED'
  | 'RESET';
