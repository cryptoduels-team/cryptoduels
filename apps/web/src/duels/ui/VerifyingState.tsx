import { ShieldCheckIcon } from '@phosphor-icons/react/dist/ssr';
import { m } from 'motion/react';
import { normalSettlementRange } from '@/duels/settlement-expectations';
import { DuelPlayerCard } from '@/duels/ui/DuelPlayerCard';

interface VerifyingStateProps {
  playerAddress: string;
  opponentAddress: string;
  onBackToLobby: () => void;
}

/**
 * Honest pending state shown while the on-chain poll is still active.
 *
 * The resolver's budget expired — but the real settlement window on-chain is
 * far longer (up to 350 blocks / ≈ 15 min). This screen tells the player the
 * system is still verifying, shows the realistic range, and keeps polling.
 *
 * Never claims a refund. Never fabricates a result. The UI only transitions
 * to result or cancelled once the chain decides.
 */
export function VerifyingState({
  playerAddress,
  opponentAddress,
  onBackToLobby,
}: VerifyingStateProps) {
  const { max } = normalSettlementRange();

  return (
    <div className="flex w-full flex-col items-center gap-8">
      {/* Heading */}
      <h1 className="font-display text-[36px] font-semibold text-foreground">Verificando…</h1>

      {/* Cards row */}
      {/* biome-ignore lint/a11y/useSemanticElements: flex container grouping related cards, not a fieldset */}
      <div role="group" className="flex items-center gap-8" aria-label="Jugadores enfrentados">
        <DuelPlayerCard variant="verifying" address={playerAddress} label="Tú" isYou={true} />

        {/* VS */}
        <span
          className="font-display text-[32px] font-bold text-accent select-none"
          style={{ textShadow: '0 0 24px var(--accent-border-translucent)' }}
          aria-hidden="true"
        >
          VS
        </span>

        <DuelPlayerCard
          variant="verifying"
          address={opponentAddress}
          label="Oponente"
          isYou={false}
        />
      </div>

      {/* Status message — what is true right now */}
      <div
        className="flex flex-col items-center gap-2 text-center"
        aria-live="polite"
        aria-atomic="true"
      >
        <p className="font-display text-[18px] font-medium text-foreground">
          La resolución está en proceso on-chain
        </p>
        <p className="font-body text-[13px] text-text-dimmed leading-relaxed">
          Normalmente se completa en <span className="text-foreground">{max.toLowerCase()}</span>.
        </p>
        <p className="font-body text-[12px] text-text-dimmed">El sistema sigue verificando…</p>
      </div>

      {/* Footer verification badge */}
      <div className="flex items-center gap-2 pt-2">
        <ShieldCheckIcon size={14} weight="light" className="text-text-dimmed" aria-hidden="true" />
        <span className="font-body text-[12px] text-text-dimmed">
          Resultado verificado en Ronin blockchain
        </span>
      </div>

      {/* Action — user can leave but keeps checking */}
      <m.button
        type="button"
        onClick={onBackToLobby}
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.98 }}
        className="mt-2 inline-flex items-center gap-2 rounded-full bg-surface-elevated px-4 py-2 font-display text-[13px] font-medium text-text-secondary transition-colors duration-[var(--motion-interaction)] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        Volver al lobby
      </m.button>
    </div>
  );
}
