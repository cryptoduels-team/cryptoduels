'use client';

import { X } from '@phosphor-icons/react';
import { cn } from '@/shared/lib/cn';
import { formatElapsedTime, MOCK_QUEUE_COUNT } from '@/matchmaking/data/mock-matchmaking';

interface SearchingStateProps {
  elapsedMs: number;
  onCancel: () => void;
}

export function SearchingState({ elapsedMs, onCancel }: SearchingStateProps) {
  return (
    <div className="flex flex-col items-center gap-4" role="status" aria-live="polite">
      {/* Status text */}
      <h2 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-foreground text-center">
        Buscando oponente...
      </h2>

      {/* Timer + queue */}
      <div className="flex flex-col items-center gap-1.5">
        <span
          className="font-mono text-[24px] font-normal text-text-dimmed tabular-nums"
          aria-label={`Tiempo de búsqueda: ${formatElapsedTime(elapsedMs)}`}
        >
          {formatElapsedTime(elapsedMs)}
        </span>
        <span className="font-body text-[14px] font-normal text-border-bright">
          Jugadores en cola: {MOCK_QUEUE_COUNT}
        </span>
      </div>

      {/* Cancel button */}
      <button
        type="button"
        onClick={onCancel}
        className={cn(
          'mt-2 flex h-[46px] items-center gap-2 rounded-full px-8',
          'bg-transparent font-display text-[15px] font-semibold text-danger',
          'border border-[var(--danger-border-muted)]',
          'hover:bg-danger/5 transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        )}
        aria-label="Cancelar búsqueda y volver al lobby"
      >
        <X size={16} weight="light" aria-hidden="true" />
        Cancelar
      </button>

      {/* Bottom info */}
      <p className="font-body text-[12px] font-normal text-border-bright text-center max-w-xs mt-2">
        Tus fondos permanecen en tu balance hasta ser emparejado
      </p>
    </div>
  );
}
