import { ShieldCheckIcon } from '@phosphor-icons/react/dist/ssr';
import { normalSettlementRange } from '@/duels/settlement-expectations';
import { DuelPlayerCard } from '@/duels/ui/DuelPlayerCard';
import { type DuelStep, DuelTimeline } from '@/duels/ui/DuelTimeline';

interface ResolvingStateProps {
  playerAddress: string;
  opponentAddress: string;
  /** On-chain duel id - shown as the verifiable reference for the first step. */
  duelId?: string;
  /** Entry amount per player, in USDC units as a display string. */
  entryAmount?: string;
}

export function ResolvingState({
  playerAddress,
  opponentAddress,
  duelId,
  entryAmount,
}: ResolvingStateProps) {
  const { min, max } = normalSettlementRange();

  // The steps the design lists, filled only with what we actually know. A
  // transaction hash we do not have is not shown at all: an invented hash
  // would look verifiable and be a lie (HANDOFF-v2 §6.7).
  const steps: DuelStep[] = [
    {
      label: 'Duelo creado en Ronin',
      detail: duelId ? `duel #${duelId}` : 'duel en curso',
      state: 'done',
    },
    {
      label: 'Bote bloqueado en escrow',
      detail: entryAmount ? `${entryAmount} USDC · 2 jugadores` : '2 jugadores',
      state: 'done',
    },
    {
      label: 'Aleatoriedad solicitada',
      detail: 'VRF · Ronin',
      state: 'done',
    },
    {
      label: 'Esperando callback',
      detail: `${min} · confirmación de bloque`,
      state: 'active',
    },
  ];

  return (
    <div className="flex w-full flex-col items-center gap-8">
      {/* Heading */}
      <h1 className="font-display text-[36px] font-semibold text-foreground">Resolviendo…</h1>

      {/* Verifiable steps — the design's answer to "why is this taking time?" */}
      <div className="w-full max-w-[420px]">
        <DuelTimeline steps={steps} />
      </div>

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
        <p className="font-display text-[18px] font-medium text-foreground">Resolución on-chain</p>
        <p className="font-body text-[13px] text-text-dimmed leading-relaxed">
          {min} – {max.toLowerCase()}
        </p>
        <p className="font-body text-[12px] text-text-dimmed font-semibold">
          Esperando la aleatoriedad.
        </p>
        <p className="font-body text-[13px] text-text-dimmed leading-relaxed">
          Ronin VRF firma la semilla. Cuando el callback confirma, el contrato calcula las dos
          tiradas y paga al ganador.
        </p>
      </div>

      {/* VRF pending badge */}
      <span className="font-display text-[10px] font-bold uppercase tracking-[0.12em] text-text-dimmed">
        SEMILLA VRF · PENDIENTE DE CALLBACK
      </span>

      {/* Trust messages (frame 18 mobile) */}
      <p className="text-center font-body text-[12px] leading-relaxed text-text-dimmed">
        El contrato espera la semilla del VRF. Tú no tienes que hacer nada.
      </p>
      <p className="text-center font-body text-[12px] leading-relaxed text-text-muted">
        Puedes cerrar la pestaña: el duelo sigue en el contrato. Al volver, el resultado estará ahí.
      </p>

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
