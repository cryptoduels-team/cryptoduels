'use client';

import { ArrowCounterClockwiseIcon, ArrowLeftIcon } from '@phosphor-icons/react';
import { m } from 'motion/react';
import type React from 'react';
import type { PracticeResult } from '@/practice/types';
import { motionDelayS, motionDurationS, motionEase } from '@/shared/lib/motion-tokens';
import { Button } from '@/shared/ui/button';

interface PracticeResultStateProps {
  result: PracticeResult;
  onRestart: () => void;
  onExit: () => void;
  /**
   * Ref forwarded from the orchestrator — focus is moved here on phase entry.
   * React 19's `useRef<T>(null)` returns `RefObject<T | null>`; accept the
   * nullable variant to match callers without a non-null assertion.
   */
  headingRef?: React.RefObject<HTMLHeadingElement | null>;
}

const OUTCOME_LABELS: Record<PracticeResult['outcome'], string> = {
  win: 'Ganaste',
  loss: 'Perdiste',
  draw: 'Tablas',
};

const OUTCOME_COLORS: Record<PracticeResult['outcome'], string> = {
  win: 'text-accent',
  loss: 'text-text-secondary',
  draw: 'text-text-muted',
};

/**
 * Practice result screen — displayed after a game resolves.
 *
 * Invariants:
 *  - NO monetary fields: no USDC, no prize, no fee, no txHash.
 *  - Rival label: always "Máquina", never "Oponente".
 *  - Outcome label maps win→Ganaste, loss→Perdiste, draw→Tablas.
 *  - aria-live="assertive" on the result region for phase-change announcement.
 */
export function PracticeResultState({
  result,
  onRestart,
  onExit,
  headingRef,
}: PracticeResultStateProps) {
  const outcomeLabel = OUTCOME_LABELS[result.outcome];
  const outcomeColor = OUTCOME_COLORS[result.outcome];

  return (
    <section
      className="flex flex-col items-center gap-8 py-12"
      aria-label="Resultado de la práctica"
    >
      {/* Result heading — assertive because this is a phase change announcement */}
      <div aria-live="assertive" aria-atomic="true">
        <m.h2
          ref={headingRef}
          tabIndex={-1}
          className={`font-display text-5xl font-bold tracking-tight ${outcomeColor}`}
          initial={{ opacity: 0, scale: 0.7 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: motionDurationS.reveal, ease: motionEase.reveal }}
        >
          {outcomeLabel}
        </m.h2>
      </div>

      {/* Player vs rival results */}
      <m.div
        className="flex flex-col items-center gap-3"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: motionDurationS.enter,
          ease: motionEase.out,
          delay: motionDelayS.stagger,
        }}
      >
        <div className="flex items-center gap-6">
          <div className="flex flex-col items-center gap-1">
            <span className="font-display text-2xl font-semibold text-foreground">
              {result.playerResult}
            </span>
            <span className="text-xs text-text-secondary">Tú</span>
          </div>

          <span className="font-display text-lg text-text-dimmed">vs</span>

          <div className="flex flex-col items-center gap-1">
            <span className="font-display text-2xl font-semibold text-foreground">
              {result.opponentResult}
            </span>
            <span className="text-xs text-text-secondary">Máquina</span>
          </div>
        </div>
      </m.div>

      {/* CTAs */}
      <m.div
        className="flex flex-col gap-3 w-full max-w-[280px]"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          duration: motionDurationS.enter,
          ease: motionEase.out,
          delay: motionDelayS.pause,
        }}
      >
        <Button
          onClick={onRestart}
          className="w-full h-12 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
        >
          <ArrowCounterClockwiseIcon size={16} weight="light" aria-hidden="true" />
          Jugar otra vez
        </Button>

        <Button
          variant="ghost"
          onClick={onExit}
          className="w-full h-12 text-sm text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
        >
          <ArrowLeftIcon size={16} weight="light" aria-hidden="true" />
          Salir
        </Button>
      </m.div>
    </section>
  );
}
