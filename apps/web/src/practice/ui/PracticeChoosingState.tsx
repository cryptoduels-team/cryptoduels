import { CheckIcon } from '@phosphor-icons/react';
import type { RefObject } from 'react';
import type { PracticeGameId } from '@/practice/types';
import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/button';
import { GAME_LIST } from './practice-game-list';

export function PracticeChoosingState({
  onSelect,
  headingRef,
}: {
  onSelect: (gameId: PracticeGameId) => void;
  /** Ref to attach to the h1 heading for focus management. */
  headingRef?: RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <div className="flex flex-col gap-6 w-full">
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="font-display text-[9.5px] font-semibold uppercase tracking-[0.14em] text-text-muted">
          PRÁCTICA · SIN USDC
        </span>
        <div className="flex items-center gap-3">
          <h1
            ref={headingRef}
            className="font-display text-3xl font-semibold tracking-tight text-foreground"
            tabIndex={-1}
            id="practice-heading"
          >
            Calienta sin arriesgar.
          </h1>
          <span className="inline-flex items-center rounded-full border border-line px-2 py-[2px] font-display text-[9.5px] font-normal text-text-secondary">
            NO CUENTA PARA RANKED
          </span>
        </div>
        <p className="text-sm text-text-secondary">
          El mismo motor, sin bote y sin afectar tu historial competitivo.
        </p>
      </div>

      <ul className="flex flex-col gap-3 w-full max-w-[360px]" aria-label="Elige un juego">
        {GAME_LIST.map(({ id, label, Icon: GameIcon }) => (
          <li key={id}>
            <Button
              variant="outline"
              onClick={() => onSelect(id)}
              className={cn(
                'w-full h-14 justify-start gap-3 px-5',
                'text-base font-medium text-foreground',
                'hover:bg-surface-elevated',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2',
              )}
            >
              <GameIcon size={20} weight="light" aria-hidden="true" />
              {label}
            </Button>
          </li>
        ))}
      </ul>

      <ul
        className="flex flex-col items-start gap-2 w-full max-w-[360px]"
        aria-label="Garantías de la práctica"
      >
        {[
          'Sin bote, sin comisión, sin historial. El bot no recibe asistencia externa.',
          'Mismo motor que ranked',
          'Sin USDC en juego',
        ].map((promise) => (
          <li
            key={promise}
            className="flex items-center gap-2 font-body text-[12px] text-text-muted"
          >
            <CheckIcon size={12} weight="bold" className="text-success" aria-hidden="true" />
            {promise}
          </li>
        ))}
      </ul>
    </div>
  );
}
