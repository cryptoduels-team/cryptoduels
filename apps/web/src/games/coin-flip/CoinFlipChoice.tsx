'use client';

import { useState, useEffect } from 'react';
import { CoinVertical } from '@phosphor-icons/react';
import type { CoinSide } from '@cryptoduels/shared/src/types/duel';

const CHOICE_TIMEOUT_MS = 10_000;
const TICK_INTERVAL_MS = 100;

interface CoinFlipChoiceProps {
  isChooser: boolean;
  onChoice: (choice: CoinSide) => void;
  onTimeout: () => void;
}

export function CoinFlipChoice({ isChooser, onChoice, onTimeout }: CoinFlipChoiceProps) {
  const [timeLeft, setTimeLeft] = useState(CHOICE_TIMEOUT_MS);
  const [chosen, setChosen] = useState<CoinSide | null>(null);
  const [timedOut, setTimedOut] = useState(false);

  // Timer: decrement only, no side effects in updater
  useEffect(() => {
    if (chosen !== null || timedOut) return;
    const interval = setInterval(() => {
      setTimeLeft((prev) => Math.max(0, prev - TICK_INTERVAL_MS));
    }, TICK_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [chosen, timedOut]);

  // Timeout detection: fires exactly once via timedOut guard
  useEffect(() => {
    if (timeLeft <= 0 && chosen === null && !timedOut) {
      setTimedOut(true);
      onTimeout();
    }
  }, [timeLeft, chosen, timedOut, onTimeout]);

  const handleChoice = (side: CoinSide) => {
    if (chosen !== null) return;
    setChosen(side);
    onChoice(side);
  };

  const secondsLeft = Math.ceil(timeLeft / 1000);
  const progress = timeLeft / CHOICE_TIMEOUT_MS;

  if (!isChooser) {
    return (
      <div className="flex flex-col items-center gap-4 py-8">
        <CoinVertical size={48} weight="light" className="animate-pulse text-accent" />
        <p className="font-display text-lg text-text-secondary">
          Tu oponente está eligiendo lado...
        </p>
        <p className="font-display text-sm text-text-dimmed">{secondsLeft}s restantes</p>
      </div>
    );
  }

  if (chosen !== null) {
    return (
      <div className="flex flex-col items-center gap-4 py-8">
        <CoinVertical size={48} weight="light" className="text-accent" />
        <p className="font-display text-lg text-foreground">
          Has elegido{' '}
          <span className="font-bold text-accent">{chosen === 'CARA' ? 'Cara' : 'Cruz'}</span>
        </p>
        <p className="font-display text-sm text-text-secondary">Esperando al lanzamiento...</p>
      </div>
    );
  }

  return (
    <div
      className="flex flex-col items-center gap-6 py-8"
      role="group"
      aria-label="Elige un lado de la moneda"
    >
      <p className="font-display text-lg text-foreground">¡Te toca elegir!</p>

      <div className="flex gap-4">
        <button
          type="button"
          onClick={() => handleChoice('CARA')}
          className="flex flex-col items-center gap-2 rounded-xl bg-surface-elevated px-8 py-4 transition-transform press-feedback hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
        >
          <CoinVertical size={40} weight="fill" className="text-accent" />
          <span className="font-display text-base font-semibold text-foreground">Cara</span>
        </button>

        <button
          type="button"
          onClick={() => handleChoice('CRUZ')}
          className="flex flex-col items-center gap-2 rounded-xl bg-surface-elevated px-8 py-4 transition-transform press-feedback hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
        >
          <CoinVertical size={40} weight="light" className="text-accent" />
          <span className="font-display text-base font-semibold text-foreground">Cruz</span>
        </button>
      </div>

      <div className="w-full max-w-xs">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
          <div
            className="h-full rounded-full bg-accent transition-all duration-100 ease-linear"
            style={{ width: `${progress * 100}%` }}
          />
        </div>
        <p className="mt-1 text-center font-display text-sm text-text-dimmed" aria-live="polite">
          {secondsLeft}s para elegir
        </p>
      </div>
    </div>
  );
}
