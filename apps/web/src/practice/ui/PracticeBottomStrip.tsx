'use client';

/**
 * Practice bottom strip — frame 12, bottom strip.
 *
 * Three facts separated by whitespace, below the row.
 */

import { CheckIcon } from '@phosphor-icons/react';

const FACTS = [
  'Sin nada en juego',
  'Mismo motor que ranked',
  'El bot no usa asistencia externa',
] as const;

export function PracticeBottomStrip() {
  return (
    <div className="flex w-full items-center justify-around border-t border-border pt-4">
      {FACTS.map((fact) => (
        <div key={fact} className="flex items-center gap-[7px]">
          <CheckIcon size={12} weight="bold" className="text-success" aria-hidden="true" />
          <span className="font-body text-[12px] text-text-muted">{fact}</span>
        </div>
      ))}
    </div>
  );
}
