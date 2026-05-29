'use client';

import { m } from 'motion/react';
import type { DuelPhase } from '@/duels/types';

/**
 * Derives the background glow color for the current duel phase.
 * Resolving/choosing/cancelled phases use the searching glow;
 * result phases switch to win or lose color.
 */
export function getGlowColor(phase: DuelPhase, isWin: boolean): string {
  if (phase === 'choosing' || phase === 'resolving' || phase === 'cancelled')
    return 'var(--matchmaking-glow-searching)';
  return isWin ? 'var(--duel-glow-win)' : 'var(--duel-glow-lose)';
}

/**
 * Fallback shown while `LiveDuelContentInner` is suspended
 * (Suspense boundary while useSearchParams resolves).
 */
export function LiveDuelFallback() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background">
      <p className="font-display text-[16px] text-text-secondary">Cargando duelo…</p>
    </div>
  );
}

/**
 * Full-page gate rendered when the player's wallet is not connected.
 * In live mode there is no mock fallback — the address must come from
 * an authoritative wallet connection.
 */
export function DuelConnectWalletGate({ onBackToLobby }: { onBackToLobby: () => void }) {
  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-background px-6">
      <p className="font-body text-[15px] text-text-secondary">Conecta tu billetera para jugar</p>
      <m.button
        type="button"
        onClick={onBackToLobby}
        whileHover={{ scale: 1.03 }}
        whileTap={{ scale: 0.97 }}
        className="rounded-full bg-accent px-6 py-2.5 font-display text-[14px] font-semibold text-accent-foreground transition-colors hover:bg-accent-hover"
      >
        Volver al lobby
      </m.button>
    </div>
  );
}
