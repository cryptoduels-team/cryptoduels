/**
 * Analytics events use snake_case (GA4/Vercel Analytics convention),
 * distinct from domain events (PascalCase) and WS message types (colon-case);
 * deposit_confirmed/withdraw_confirmed track client-side tx confirmations.
 *
 * PRIVACY RULE: no wallet address ever leaves the browser through this module.
 * An address is personal data (see docs/compliance.md), and the provider is a
 * third-party processor, so events carry the fact (a count, an outcome, an id),
 * never the identity. The mismatch event used to send the two addresses; the
 * duel id describes it just as well.
 */

import { track as vaTrack } from '@vercel/analytics';

/** Property contract per event: a typo or a missing field is a compile error. */
export interface GameEventProps {
  duel_created: { gameType: number; tier: number };
  duel_resolved: { gameType: number; outcome?: 'win' | 'loss' };
  duel_mismatch: { duelId: string };
  deposit_confirmed: { amount: number };
  withdraw_confirmed: { amount: number };
  match_pending_timeout: { tier: number };
  matchmaking_entry_failed: { gameType: number; tier: number };
  bot_consent_accepted: { tier: number; gameType: number };
  bot_consent_declined: { tier: number; gameType: number };
}

export type ValidEvent = keyof GameEventProps;

const VALID_EVENTS: readonly ValidEvent[] = [
  'duel_created',
  'duel_resolved',
  'duel_mismatch',
  'deposit_confirmed',
  'withdraw_confirmed',
  'match_pending_timeout',
  'matchmaking_entry_failed',
  'bot_consent_accepted',
  'bot_consent_declined',
];

/**
 * Track a game event. Fire-and-forget by contract: it can never throw, because
 * every call site sits inside a try/catch whose failure UI describes the real
 * operation. A beacon that throws must not turn a successful deposit into a
 * "deposit failed" toast.
 *
 * @param event - Allowed event name (see GameEventProps for its properties)
 * @param properties - The properties that event declares, and nothing else
 */
export function trackEvent<K extends ValidEvent>(event: K, properties?: GameEventProps[K]): void {
  try {
    if (!VALID_EVENTS.includes(event)) {
      return;
    }

    // @vercel/analytics is client-only — guard against SSR execution.
    if (typeof window === 'undefined') {
      return;
    }

    vaTrack(event, properties as Record<string, string | number | boolean>);
  } catch {
    // Intentionally swallowed — see the contract above. An analytics failure is
    // never the caller's failure, and there is nowhere safe to report it from.
  }
}
