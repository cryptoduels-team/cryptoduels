/**
 * Constitution #8 — bot consent UI (odd/tasks/bot-fallback-liveness.md T2 web).
 *
 * Rendered inside /matchmaking when the worker offered a bot opponent
 * (`queue:bot_offered`). The player DECIDES:
 *  - "Duelar contra el bot" sends `queue:bot_accepted` (single-use offer).
 *  - "Seguir buscando" sends `queue:leave`? No — leaving is NOT the decline:
 *    the player was already removed from the queue by the timeout handler.
 *    The decline is the offer expiring (silence) — here an explicit decline
 *    button sends `queue:leave` to confirm the exit and returns to idle.
 *
 * The offer has its own countdown (client-derived deadline). At 0 the offer
 * is dead server-side too — the UI hides the accept button.
 */

'use client';

import { GAME_META } from '@cryptoduels/shared/constants/games';
import type { GameType } from '@cryptoduels/shared/types/duel';
import { m } from 'motion/react';
import { useCountdown } from '@/matchmaking/hooks/useCountdown';
import { trackEvent } from '@/shared/lib/analytics';
import { useWsContext } from '@/ws/WebSocketProvider';

const FADE_PROPS = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
} as const;

export function BotOfferCard() {
  const ws = useWsContext();
  const offer = ws.botOffer;
  // S5d (bot-consent-settlement-fix): the countdown is the RELATIVE window
  // (expiresInMs-derived `expiresAt` minus now, client clock, same as the
  // deadline derivation in the reducer) — the old `Math.max(1, …)` frozen the
  // display at 1s for the whole 30s offer TTL and the empty onComplete never
  // cleared the card, leaving a dead offer UI the server no longer honors.
  const fromSeconds = offer ? Math.max(1, Math.floor(offer.expiresAt - Date.now() / 1000)) : 1;
  const remaining = useCountdown(offer !== null, fromSeconds, () => {
    if (!ws.botOffer) return;
    ws.dispatch({ type: 'CLEAR_BOT_OFFER' });
  });

  if (!offer) return null;

  const gameName = GAME_META[offer.gameType as GameType]?.name ?? 'Duelo';
  const accept = () => {
    trackEvent('bot_consent_accepted', { tier: offer.tier, gameType: offer.gameType ?? -1 });
    ws.send({ type: 'queue:bot_accepted' });
  };
  const decline = () => {
    trackEvent('bot_consent_declined', { tier: offer.tier, gameType: offer.gameType ?? -1 });
    // Explicit decline: confirm the exit (the timeout handler already removed
    // the player; queue:leave returns the clean ack and resets the UI).
    ws.send({ type: 'queue:leave' });
    ws.dispatch({ type: 'RESET_MATCH' });
  };

  return (
    <m.div
      key="bot-offer"
      {...FADE_PROPS}
      className="flex w-full max-w-[360px] flex-col items-center gap-3 rounded-2xl border border-[var(--accent-border-translucent)] bg-card px-6 py-5"
      role="dialog"
      aria-label="Oferta de duelo contra bot"
    >
      <p className="font-display text-[16px] font-semibold text-foreground">
        ¿Duelar contra el bot?
      </p>
      <p className="text-center font-body text-[14px] font-normal text-text-secondary">
        Nadie ha emparejado contigo en {gameName}. Puedes jugar contra un bot con la misma entrada.
      </p>
      <p className="font-body text-[13px] font-normal text-text-muted" aria-live="polite">
        Oferta válida: {remaining}s
      </p>
      <button
        type="button"
        onClick={accept}
        disabled={remaining <= 0}
        className="flex h-[44px] w-full items-center justify-center rounded-full bg-accent font-display text-[15px] font-semibold text-accent-foreground transition-colors hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Aceptar bot
      </button>
      <button
        type="button"
        onClick={decline}
        className="flex h-[44px] w-full items-center justify-center rounded-full bg-transparent font-display text-[15px] font-semibold text-text-secondary transition-colors hover:bg-foreground/5"
      >
        No, salir
      </button>
    </m.div>
  );
}
