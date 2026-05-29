'use client';

/**
 * useBotOfferHandler — accept / decline wrappers for `queue:bot_offered`
 * (Property #8 of MATCHMAKING-CONSTITUTION).
 *
 * Owns local "submitted" state so a double-tap on Accept (or a frantic toggle
 * between Accept and Cancelar) cannot dispatch the wire message twice. The
 * server is idempotent per address (acceptBotMatch is a no-op when no offer
 * is pending), but skipping the redundant message keeps the wire clean and
 * the dev-tools tab readable.
 *
 * The hook is decoupled from `useWsContext` — it takes `send` directly so it
 * can be tested with a plain `vi.fn()` and reused in any context that
 * exposes a message dispatcher.
 */

import { useCallback, useRef } from 'react';

type Send = (msg: { type: 'queue:bot_accepted' } | { type: 'queue:leave' }) => void;

export interface BotOfferHandler {
  /** Send `queue:bot_accepted`. No-op after first call until `reset()`. */
  readonly acceptBotOffer: () => void;
  /** Send `queue:leave` (decline). No-op after first call until `reset()`. */
  readonly declineBotOffer: () => void;
  /** Clear the submitted flag so the handler is reusable for the next offer. */
  readonly reset: () => void;
}

export function useBotOfferHandler(send: Send): BotOfferHandler {
  const submittedRef = useRef(false);

  // react-doctor-disable-next-line react-doctor/react-compiler-no-manual-memoization -- returned in public API; stable identity prevents churn at call sites that dep on it
  const acceptBotOffer = useCallback(() => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    send({ type: 'queue:bot_accepted' });
  }, [send]);

  // react-doctor-disable-next-line react-doctor/react-compiler-no-manual-memoization -- returned in public API; stable identity prevents churn at call sites that dep on it
  const declineBotOffer = useCallback(() => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    send({ type: 'queue:leave' });
  }, [send]);

  const reset = () => {
    submittedRef.current = false;
  };

  return { acceptBotOffer, declineBotOffer, reset };
}
