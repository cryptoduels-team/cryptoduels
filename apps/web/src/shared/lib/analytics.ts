/**
 * Analytics events use snake_case (GA4/Vercel Analytics convention),
 * distinct from domain events (PascalCase) and WS message types (colon-case);
 * deposit_confirmed/withdraw_confirmed track client-side tx confirmations.
 */

import { track as vaTrack } from '@vercel/analytics';

const VALID_EVENTS = [
  'duel_created',
  'duel_resolved',
  'duel_mismatch',
  'deposit_confirmed',
  'withdraw_confirmed',
] as const;

type ValidEvent = (typeof VALID_EVENTS)[number];

/**
 * Track a game event with optional string/number/boolean properties.
 *
 * @param event - Allowed event name (duel_created, duel_resolved, duel_mismatch, deposit_confirmed, withdraw_confirmed)
 * @param properties - Optional key-value pairs (string, number, or boolean values)
 */
export function trackEvent(
  event: ValidEvent,
  properties?: Record<string, string | number | boolean>,
): void {
  if (!VALID_EVENTS.includes(event)) {
    return;
  }

  // @vercel/analytics is client-only — guard against SSR execution.
  if (typeof window === 'undefined') {
    return;
  }

  vaTrack(event, properties);
}
