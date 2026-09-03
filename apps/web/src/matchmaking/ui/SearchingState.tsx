'use client';

import { XIcon } from '@phosphor-icons/react/dist/ssr';
import { m } from 'motion/react';
import { useEffect, useState } from 'react';
import { formatElapsedTime } from '@/matchmaking/data/matchmaking-data';
import { cn } from '@/shared/lib/cn';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { spring } from '@/shared/lib/motion';

interface SearchingStateProps {
  elapsedMs: number;
  onCancel: () => void;
}

export function SearchingState({ elapsedMs, onCancel }: SearchingStateProps) {
  const [queueCount, setQueueCount] = useState<number | null>(null);

  useEffect(() => {
    if (!IS_MOCK_MODE) return;
    import('@/matchmaking/data/mock-matchmaking').then((mod) =>
      setQueueCount(mod.MOCK_QUEUE_COUNT),
    );
  }, []);

  return (
    <div className="flex flex-col items-center gap-4" role="status" aria-live="polite">
      {/* Status text */}
      <h2 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-foreground text-center">
        Buscando oponente…
      </h2>

      {/* Timer + queue */}
      <div className="flex flex-col items-center gap-1.5">
        <span
          role="timer"
          className="font-mono text-[24px] font-normal text-text-dimmed tabular-nums"
          aria-label={`Tiempo de búsqueda: ${formatElapsedTime(elapsedMs)}`}
        >
          {formatElapsedTime(elapsedMs)}
        </span>
        {queueCount !== null && (
          <span className="font-body text-[14px] font-normal text-text-muted">
            Jugadores en cola: {queueCount}
          </span>
        )}
      </div>

      {/* Cancel button */}
      <m.button
        type="button"
        onClick={onCancel}
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.97 }}
        transition={spring.press}
        className={cn(
          'mt-2 flex h-[46px] items-center gap-2 rounded-full px-8',
          'bg-transparent font-display text-[15px] font-semibold text-danger',
          'border border-[var(--danger-border-muted)]',
          'hover:bg-danger/5 transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        )}
        aria-label="Cancelar búsqueda y volver al lobby"
      >
        <XIcon size={16} weight="light" aria-hidden="true" />
        Cancelar
      </m.button>

      {/* Bottom info */}
      <p className="font-body text-[12px] font-normal text-text-muted text-center max-w-xs mt-2">
        Tus fondos permanecen en tu balance hasta ser emparejado
      </p>
    </div>
  );
}
