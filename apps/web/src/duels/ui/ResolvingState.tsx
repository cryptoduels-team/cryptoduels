import { ShieldCheckIcon } from '@phosphor-icons/react/dist/ssr';
import { normalSettlementRange } from '@/duels/settlement-expectations';
import { DuelPlayerCard } from '@/duels/ui/DuelPlayerCard';

interface ResolvingStateProps {
  playerAddress: string;
  opponentAddress: string;
}

export function ResolvingState({ playerAddress, opponentAddress }: ResolvingStateProps) {
  const { min, max } = normalSettlementRange();

  return (
    <div className="flex w-full flex-col items-center gap-8">
      {/* Heading */}
      <h1 className="font-display text-[36px] font-semibold text-foreground">Resolviendo…</h1>

      {/* Cards row */}
      {/* biome-ignore lint/a11y/useSemanticElements: flex container grouping related cards, not a fieldset */}
      <div role="group" className="flex items-center gap-8" aria-label="Jugadores enfrentados">
        <DuelPlayerCard variant="resolving" address={playerAddress} label="Tú" isYou={true} />

        {/* VS */}
        <span
          className="font-display text-[32px] font-bold text-accent select-none"
          style={{ textShadow: '0 0 24px var(--accent-border-translucent)' }}
          aria-hidden="true"
        >
          VS
        </span>

        <DuelPlayerCard
          variant="resolving"
          address={opponentAddress}
          label="Oponente"
          isYou={false}
        />
      </div>

      {/* VRF status */}
      <div className="flex flex-col items-center gap-2" aria-live="polite" aria-atomic="true">
        <p className="font-display text-[18px] font-medium text-foreground">
          Resolviendo on-chain…
        </p>
        <p className="font-body text-[13px] text-text-dimmed leading-relaxed">
          Normalmente en{' '}
          <span className="text-foreground">
            {min} – {max.toLowerCase()}
          </span>
          .
        </p>
        <p className="font-body text-[12px] text-text-dimmed">
          VRF callback pendiente — la cadena decide.
        </p>
      </div>

      {/* Footer verification badge */}
      <div className="flex items-center gap-2 pt-2">
        <ShieldCheckIcon size={14} weight="light" className="text-text-dimmed" aria-hidden="true" />
        <span className="font-body text-[12px] text-text-dimmed">
          Resultado verificado en Ronin blockchain
        </span>
      </div>
    </div>
  );
}
